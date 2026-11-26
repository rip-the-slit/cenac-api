import db from '../config/db.js';
import { User } from '../models/index.js';

class UserRepository {
  constructor(db) {
    this.db = db;
  }

  findById(id, ignoreInactive = true) {
    const query = this.db.prepare(`SELECT id, name, password, phone, user_level as "userLevel"
                                  FROM user WHERE id = ?${ignoreInactive ? " AND active = 1" : ""}`);
    const result = query.get(id);
    
    if (!result) return null;
    return new User(result.id, result.name, result.userLevel, result.password, result.phone);
  }

  findAll(ignoreInactive = true) {
    const query = this.db.prepare(
      `SELECT id, name, phone, user_level as "userLevel" FROM user${ignoreInactive ? " WHERE active = 1" : ""}`
    );
    const results = query.all();
    
    return results.map(row => new User(row.id, row.name, row.userLevel, null, row.phone));
  }

  findAllUserLevels() {
    return ["Administrador", "Coordinador", "Profesor"];
  }

  create(user) {
    const query = this.db.prepare(
      `INSERT INTO user (name, user_level, password, phone) VALUES (?, ?, ?, ?)`
    );
    return query.run(
      user.name,
      user.userLevel,
      user.password,
      user.phone ?? null
    )
  }

  update(id, userData) {
    const query = this.db.prepare(`UPDATE user 
                                  SET name = ?, 
                                  user_level = ?, 
                                  password = ?, phone = ?
                                  WHERE id = ?`);
    return query.run(userData.name, userData.userLevel, userData.password, userData.phone ?? null, id);
  }

  delete(id) {
    const query = this.db.prepare("UPDATE user SET active = 0 WHERE id = ?");
    return query.run(id);
  }
}

export default new UserRepository(db);
