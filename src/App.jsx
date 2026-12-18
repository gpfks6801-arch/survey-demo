import Survey from './Survey.jsx';
import Admin from './Admin.jsx';

export default function App() {
  // 주소가 /admin 으로 시작하면 관리 화면, 아니면 설문 화면
  const isAdmin = window.location.pathname.startsWith('/admin');
  return isAdmin ? <Admin /> : <Survey />;
}
