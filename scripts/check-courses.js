// 운영 코스 파일 형식 검사: npm run courses:check
import { loadCourses, visibleCourses } from '../lib/curated-courses.js';
const { courses, errors } = loadCourses();
if (errors.length) {
  console.error(`코스 파일에 고칠 곳이 ${errors.length}개 있습니다:\n- ` + errors.join('\n- '));
  process.exit(1);
}
const visible = visibleCourses();
console.log(`형식 정상: 전체 ${courses.length}개, 지금 공개 중 ${visible.length}개 (published=false 또는 기간이 끝난 코스는 숨김)`);
for (const course of courses) console.log(`- ${course.published ? '공개' : '초안'} ${course.slug} · ${course.title}${visible.some(item => item.slug === course.slug) ? '' : ' (현재 목록에 안 보임)'}`);
