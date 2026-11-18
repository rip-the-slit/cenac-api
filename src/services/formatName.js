export default function formatName(name) {
  if (typeof name !== "string") return name;
  return name.trim().toLowerCase().replace(
    /(^|[\s'’\-])(\p{L})/gu,
    (_, separator, initial) => separator + initial.toUpperCase()
  );
}
