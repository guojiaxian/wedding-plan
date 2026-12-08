// 线上强制重置某个账号的密码（无需知道原密码）
//
// 用法（在项目根目录执行）：
//   node server/reset-password.js --list
//   node server/reset-password.js <账号名称> <新密码>
//   node server/reset-password.js <账号名称> <新密码> --logout   # 同时踢掉该账号所有已登录设备
//
// 说明：密码长度不限；--logout 会销毁该账号的全部会话，其他设备需重新登录。
// 若 .env 里自定义过 DB_PATH，请同样加在前面，例如：
//   DB_PATH=/path/to/wedding.db node server/reset-password.js 郭嘉贤 新密码
import { db } from './db.js'
import { hashPassword } from './auth.js'

const args = process.argv.slice(2)
const logout = args.includes('--logout')
const positional = args.filter(a => !a.startsWith('--'))

function listUsers() {
  const rows = db.prepare(`
    SELECT u.id, u.username, COUNT(s.token_hash) AS sessions
    FROM users u LEFT JOIN sessions s ON s.user_id = u.id
    GROUP BY u.id ORDER BY u.id
  `).all()
  if (!rows.length) {
    console.log('（数据库中还没有任何账号）')
    return
  }
  console.log('现有账号：')
  for (const r of rows) console.log(`  #${r.id}  ${r.username}  （在线会话 ${r.sessions} 个）`)
}

function usage() {
  console.log(`
用法：
  node server/reset-password.js --list                      查看所有账号
  node server/reset-password.js <账号名称> <新密码>            重置密码
  node server/reset-password.js <账号名称> <新密码> --logout   重置密码并强制下线所有设备

示例：
  node server/reset-password.js 郭嘉贤 'NewPass2026' --logout
`)
}

if (args.includes('--list') || positional.length === 0) {
  listUsers()
  if (positional.length === 0 && !args.includes('--list')) usage()
  process.exit(0)
}

const [username, password] = positional
if (!password) {
  console.error('✗ 缺少新密码。密码含特殊字符时请用单引号包裹，如：\'a&b#c\'')
  process.exit(1)
}

const user = db.prepare('SELECT id, username FROM users WHERE username = ?').get(String(username).trim())
if (!user) {
  console.error(`✗ 找不到账号「${username}」`)
  listUsers()
  process.exit(1)
}

db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
  .run(hashPassword(password), new Date().toISOString(), user.id)

let killed = 0
if (logout) {
  killed = Number(db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id).changes)
}

console.log(`✓ 已重置账号「${user.username}」的密码`)
console.log(logout ? `✓ 已强制下线该账号的全部设备（清除会话 ${killed} 个）` : '（该账号已登录的设备不会被踢下线；如需强制下线请加 --logout）')
