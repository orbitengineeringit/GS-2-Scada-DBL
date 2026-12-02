const { execSync } = require('child_process');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const cmd = `"${chromePath}" --headless=new --disable-gpu --dump-dom "http://localhost:5173/login"`;
const html = execSync(cmd).toString();
console.log('DOM length:', html.length);
console.log('Includes login-card:', html.includes('login-card'));
