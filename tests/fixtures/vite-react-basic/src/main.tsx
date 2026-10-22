import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  const [visible, setVisible] = useState(false);
  return <main>
    <h1>Consumer fixture</h1>
    <button type="button" onClick={() => setVisible(true)}>添加动态对象</button>
    {visible && <section>
      <div className="consumer-banner">动态已确认对象</div>
      <div className="consumer-pending">动态待确认对象</div>
      <div className="consumer-banner" data-component="HostDefined">宿主显式对象</div>
    </section>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
