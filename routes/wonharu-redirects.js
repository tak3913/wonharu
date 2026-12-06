// 세일로·덕질달력 시절 화면 주소를 원하루 화면으로 보낸다. API(/api/...)는 건드리지 않는다.
import { Router } from 'express';
import { courseDay } from '../lib/wonharu-courses.js';

export const wonharuRedirects = Router();
const moved = (paths, target) => wonharuRedirects.get(paths, (req, res) => res.redirect(301, typeof target === 'function' ? target(req) : target));

// 예전 홈(/?detail=, /?category=, /?region=)은 새 홈으로.
wonharuRedirects.get('/', (req, res, next) => (req.query.detail || req.query.category || req.query.region ? res.redirect(301, '/') : next()));
moved(['/sailro', '/discover', '/community', '/community/*rest', '/explorers/*rest', '/journals/*rest', '/shipyard', '/collection',
  '/profile-settings', '/notifications', '/operations', '/design-review', '/index.html', '/culture-calendar.html'], '/');
moved(['/explore', '/explore.html', '/events', '/events/*rest', '/exhibitions/*rest', '/shows/*rest'], '/seoul-events');
moved(['/my-log'], '/library');
moved(['/create-course'], '/draw');
moved(['/plans', '/calendar', '/calendar.html'], '/my-calendar');
moved(['/community-policy', '/report-guide'], '/terms');
// 추천 코스와 출발 화면은 같은 이름의 원하루 하루로.
moved(['/courses/:slug', '/trip/:slug'], req => courseDay(req.params.slug) ? '/day/' + encodeURIComponent(req.params.slug) : '/');
