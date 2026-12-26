// 提案の JSON を、画面と同じ検査にかける。標準入力: {result, route, markers}
require('../dist/course-data.js');
let input = '';
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  const { result, route, markers } = JSON.parse(input);
  try {
    globalThis.courseData.parse(JSON.stringify(result), { route, markers });
  } catch (error) {
    process.stdout.write(error.message);
    process.exit(1);
  }
});
