import { useStartupChecks } from '../hooks/useStartupChecks';

export default function App() {
  const c = useStartupChecks();
  return (
    <main>
      <h1>Study Haven</h1>
      <p>Project foundation check</p>
      <div className="status">Backend: <b>{c.backend}</b></div>
      <div className="status">Database: <b>{c.database}</b></div>
      <div className="status">C++ / WebAssembly engine: <b>{c.engine}</b></div>
    </main>
  );
}
