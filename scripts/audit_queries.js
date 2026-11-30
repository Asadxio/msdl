const fs = require('fs');
const path = require('path');

function walk(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat && stat.isDirectory()) {
      if (file !== 'node_modules' && file !== '.expo') {
        results = results.concat(walk(full));
      }
    } else if (file.endsWith('.ts') || file.endsWith('.tsx')) {
      results.push(full);
    }
  });
  return results;
}

const files = walk('./frontend');
console.log('=== USERS QUERIES (LIST / GET) ===');
files.forEach(f => {
  const c = fs.readFileSync(f, 'utf8');
  const lines = c.split('\n');
  lines.forEach((l, i) => {
    if (l.includes("collection(db, 'users')") || l.includes('collection(db, "users")') || l.includes("doc(db, 'users'")) {
      console.log(`${f}:${i+1}: ${l.trim()}`);
      for (let j = 1; j <= 3; j++) {
        if (lines[i+j]) console.log(`   +${j}: ${lines[i+j].trim()}`);
      }
    }
  });
});

console.log('\n=== CHATS QUERIES (LIST / GET) ===');
files.forEach(f => {
  const c = fs.readFileSync(f, 'utf8');
  const lines = c.split('\n');
  lines.forEach((l, i) => {
    if (l.includes("collection(db, 'chats')") || l.includes('collection(db, "chats")') || l.includes("doc(db, 'chats'")) {
      console.log(`${f}:${i+1}: ${l.trim()}`);
      for (let j = 1; j <= 3; j++) {
        if (lines[i+j]) console.log(`   +${j}: ${lines[i+j].trim()}`);
      }
    }
  });
});
