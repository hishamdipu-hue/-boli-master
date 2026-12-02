import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('BOLI interface rendering error:', error, info?.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main role="alert" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: '#07111f', color: '#e8f5f4', textAlign: 'center' }}>
          <section style={{ width: '100%', maxWidth: 380 }}>
            <div style={{ color: '#65d8c7', fontSize: 12, letterSpacing: '0.22em', marginBottom: 14 }}>BOLI</div>
            <h1 style={{ fontSize: 22, margin: '0 0 10px' }}>A momentary interruption</h1>
            <p style={{ color: '#a9c2c4', lineHeight: 1.6, margin: '0 0 22px' }}>The page encountered an unexpected problem. Your saved memories and account data have not been deleted. Try loading the page again.</p>
            <button type="button" onClick={() => window.location.reload()} style={{ border: '1px solid #55bfb2', borderRadius: 999, padding: '12px 22px', background: '#103b3d', color: '#e8ffff', fontWeight: 700 }}>Reload BOLI</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
