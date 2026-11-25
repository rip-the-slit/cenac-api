package main

import (
	"archive/tar"
	"bufio"
	"bytes"
	"compress/gzip"
	"crypto/rand"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

//go:embed payload.tar.gz
var payload []byte

func extract(target string) error {
	compressed, err := gzip.NewReader(bytes.NewReader(payload))
	if err != nil {
		return err
	}
	defer compressed.Close()

	archive := tar.NewReader(compressed)
	for {
		entry, err := archive.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}

		name := filepath.Clean(filepath.FromSlash(entry.Name))
		if name == "." || filepath.IsAbs(name) || name == ".." || strings.HasPrefix(name, ".."+string(os.PathSeparator)) {
			return fmt.Errorf("invalid archive path: %q", entry.Name)
		}
		path := filepath.Join(target, name)
		switch entry.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(path, 0755); err != nil {
				return err
			}
		case tar.TypeReg, tar.TypeRegA:
			if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
				return err
			}
			file, err := os.OpenFile(path, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0644)
			if err != nil {
				return err
			}
			_, copyErr := io.Copy(file, archive)
			closeErr := file.Close()
			if copyErr != nil {
				return copyErr
			}
			if closeErr != nil {
				return closeErr
			}
		default:
			return fmt.Errorf("unsupported archive entry: %q", entry.Name)
		}
	}
}

func runtimeDir(cache string) (string, error) {
	checksum := sha256.Sum256(payload)
	name := "runtime-" + hex.EncodeToString(checksum[:8])
	target := filepath.Join(cache, name)
	ready := filepath.Join(target, ".ready")
	if _, err := os.Stat(ready); err == nil {
		return target, nil
	}

	temporary, err := os.MkdirTemp(cache, "install-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(temporary)
	if err := extract(temporary); err != nil {
		return "", err
	}
	if err := os.WriteFile(filepath.Join(temporary, ".ready"), []byte("ok"), 0644); err != nil {
		return "", err
	}
	if err := os.Rename(temporary, target); err != nil {
		if _, readyErr := os.Stat(ready); readyErr != nil {
			return "", err
		}
	}
	return target, nil
}

const launcherName = "cenac-api-win7-selfcontained.exe"

func fileHash(filename string) ([]byte, error) {
	file, err := os.Open(filename)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return nil, err
	}
	return hash.Sum(nil), nil
}

func installFile(source, target string, replace bool) error {
	input, err := os.Open(source)
	if err != nil {
		return err
	}
	defer input.Close()
	output, err := os.CreateTemp(filepath.Dir(target), ".cenac-install-*")
	if err != nil {
		return err
	}
	defer os.Remove(output.Name())
	_, copyErr := io.Copy(output, input)
	closeErr := output.Close()
	if copyErr != nil {
		return copyErr
	}
	if closeErr != nil {
		return closeErr
	}
	if replace {
		return os.Rename(output.Name(), target)
	}
	from, err := syscall.UTF16PtrFromString(output.Name())
	if err != nil {
		return err
	}
	to, err := syscall.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	// MoveFile publishes the completed copy without overwriting an existing file.
	return syscall.MoveFile(from, to)
}

func importLocalData(source, target string) error {
	_, legacyErr := os.Stat(filepath.Join(target, "students.db"))
	if legacyErr != nil && !errors.Is(legacyErr, os.ErrNotExist) {
		return legacyErr
	}
	for _, name := range []string{".env", "period-roster.json", "cenac.db", "students.db"} {
		from := filepath.Join(source, name)
		to := filepath.Join(target, name)
		if filepath.Ext(name) == ".db" && legacyErr == nil {
			continue
		}
		if name == "students.db" {
			to = filepath.Join(target, "cenac.db")
		}
		if _, err := os.Stat(to); err == nil {
			continue
		} else if !errors.Is(err, os.ErrNotExist) {
			return err
		}
		if _, err := os.Stat(from); errors.Is(err, os.ErrNotExist) {
			continue
		} else if err != nil {
			return err
		}
		if filepath.Ext(name) == ".db" {
			for _, suffix := range []string{"-journal", "-wal", "-shm"} {
				if _, err := os.Stat(from + suffix); err == nil {
					return fmt.Errorf("cierre la version anterior y recupere la base de datos antes de copiar %s", from)
				} else if !errors.Is(err, os.ErrNotExist) {
					return err
				}
			}
		}
		if err := installFile(from, to, false); err != nil && !errors.Is(err, os.ErrExist) {
			return fmt.Errorf("no se pudo copiar %s: %w", from, err)
		}
	}
	return nil
}

func createDesktopShortcut(executable string) error {
	const script = `$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
$desktop = $shell.SpecialFolders.Item('Desktop')
$shortcut = $shell.CreateShortcut((Join-Path $desktop 'Cenac JGR.lnk'))
$shortcut.TargetPath = $env:CENAC_INSTALLED_EXE
$shortcut.WorkingDirectory = [IO.Path]::GetDirectoryName($env:CENAC_INSTALLED_EXE)
$shortcut.Save()`
	powershell := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	command := exec.Command(powershell, "-NoProfile", "-NonInteractive", "-Command", script)
	command.Env = append(os.Environ(), "CENAC_INSTALLED_EXE="+executable)
	if output, err := command.CombinedOutput(); err != nil {
		return fmt.Errorf("no se pudo crear el acceso directo: %w: %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}

func run() error {
	cache, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	workingDir := filepath.Join(cache, "CenacApi")
	installed := filepath.Join(workingDir, launcherName)
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	if !strings.EqualFold(executable, installed) {
		return install(executable, installed)
	}
	return startServer(workingDir)
}

func install(executable, installed string) error {
	workingDir := filepath.Dir(installed)
	if err := os.MkdirAll(workingDir, 0755); err != nil {
		return err
	}
	installedHash, err := fileHash(installed)
	if err == nil {
		installerHash, err := fileHash(executable)
		if err != nil {
			return err
		}
		if bytes.Equal(installedHash, installerHash) {
			command := exec.Command(installed)
			command.Dir = workingDir
			command.Stdin, command.Stdout, command.Stderr = os.Stdin, os.Stdout, os.Stderr
			return command.Run()
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}

	fmt.Println("Instalando Cenac JGR...")
	if _, err := runtimeDir(workingDir); err != nil {
		return err
	}
	if installedHash == nil {
		if err := importLocalData(filepath.Dir(executable), workingDir); err != nil {
			return err
		}
	}
	if err := createDesktopShortcut(installed); err != nil {
		return err
	}
	if err := installFile(executable, installed, installedHash != nil); err != nil {
		return fmt.Errorf("no se pudo instalar el ejecutable; cierre Cenac JGR e intente de nuevo: %w", err)
	}
	fmt.Println("Instalacion completada. Abra Cenac JGR desde el acceso directo del escritorio.")
	fmt.Println("Presione Enter para cerrar esta ventana.")
	bufio.NewReader(os.Stdin).ReadString('\n')
	return nil
}

func startServer(workingDir string) error {
	fmt.Print("Cargando...")
	runtime, err := runtimeDir(workingDir)
	if err != nil {
		return err
	}
	nodePath := filepath.Join(runtime, "node.exe")
	if os.Getenv("JWT_SECRET") == "" {
		path := filepath.Join(workingDir, ".env")
		if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
			secret := make([]byte, 32)
			if _, err := rand.Read(secret); err != nil {
				return err
			}
			file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
			if err != nil && !errors.Is(err, os.ErrExist) {
				return err
			}
			if err == nil {
				_, writeErr := fmt.Fprintf(file, "JWT_SECRET=%s\n", hex.EncodeToString(secret))
				closeErr := file.Close()
				if writeErr != nil {
					return writeErr
				}
				if closeErr != nil {
					return closeErr
				}
			}
		} else if err != nil {
			return err
		}
	}
	nodeEnv := append(os.Environ(), "NODE_SKIP_PLATFORM_CHECK=1")
	command := exec.Command(nodePath, filepath.Join(runtime, "src", "app.js"))
	command.Dir = workingDir
	command.Env = nodeEnv
	command.Stdin = os.Stdin
	logPath := filepath.Join(workingDir, "cenac-api.log")
	logFile, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer logFile.Close()
	fmt.Fprintf(logFile, "\n--- %s ---\n", time.Now().Format(time.RFC3339))
	versionCommand := exec.Command(nodePath, "--version")
	versionCommand.Env = nodeEnv
	version, versionErr := versionCommand.Output()
	if versionErr != nil {
		var exitErr *exec.ExitError
		if errors.As(versionErr, &exitErr) && len(exitErr.Stderr) > 0 {
			fmt.Fprintln(io.MultiWriter(os.Stderr, logFile), strings.TrimSpace(string(exitErr.Stderr)))
		}
		return fmt.Errorf("could not run %s: %w", nodePath, versionErr)
	}
	fmt.Fprintf(logFile, "Node: %s (%s)\n", nodePath, strings.TrimSpace(string(version)))
	command.Stdout = io.MultiWriter(os.Stdout, logFile)
	command.Stderr = io.MultiWriter(os.Stderr, logFile)
	clearCommand := exec.Command("cmd.exe", "/d", "/c", "cls")
	clearCommand.Stdin = os.Stdin
	clearCommand.Stdout = os.Stdout
	clearCommand.Stderr = os.Stderr
	if err := clearCommand.Run(); err != nil {
		fmt.Fprintf(logFile, "Could not clear terminal: %v\n", err)
	}
	if err := command.Run(); err != nil {
		fmt.Fprintf(logFile, "Server exited: %v\n", err)
		return fmt.Errorf("server exited; see %s: %w", logPath, err)
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		fmt.Fprintln(os.Stderr, "Press Enter to close this window.")
		bufio.NewReader(os.Stdin).ReadString('\n')
		os.Exit(1)
	}
}
