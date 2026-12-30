import { ImageResponse } from 'next/og';

export const alt = 'RippleGraph | Dependency Graph & PR Blast-Radius Analyzer';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#09090B',
          color: '#FAFAFA',
          padding: '56px 68px',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        }}
      >
        {/* Minimal Brand Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '999px',
                backgroundColor: '#F5A623',
              }}
            />
            <span
              style={{
                fontSize: '20px',
                fontWeight: 600,
                letterSpacing: '-0.02em',
              }}
            >
              RippleGraph
            </span>
          </div>
          <span
            style={{
              fontSize: '15px',
              color: '#606570',
              fontFamily: 'ui-monospace, monospace',
            }}
          >
            ripplegraph.ca
          </span>
        </div>

        {/* Center Editorial Split */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '56px',
            flex: 1,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              maxWidth: '560px',
            }}
          >
            <div
              style={{
                fontSize: '60px',
                lineHeight: 1.04,
                fontWeight: 600,
                letterSpacing: '-0.04em',
                color: '#FAFAFA',
              }}
            >
              Know what breaks before you merge.
            </div>
            <div
              style={{
                marginTop: '22px',
                fontSize: '22px',
                lineHeight: 1.5,
                color: '#9A9FA9',
              }}
            >
              Static import graphs, transitive blast radius, and circular dependency
              detection for any public GitHub repo or Pull Request.
            </div>
          </div>

          {/* Minimal Dark Studio Card */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              width: '420px',
              backgroundColor: '#0F1014',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '12px',
              padding: '22px',
              fontFamily: 'ui-monospace, monospace',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '13px',
                color: '#606570',
                marginBottom: '6px',
              }}
            >
              <span>pmndrs/zustand</span>
              <span style={{ color: '#F2555A' }}>64.7% blast</span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                border: '1px solid rgba(245,166,35,0.65)',
                borderRadius: '8px',
                backgroundColor: 'rgba(245,166,35,0.08)',
                padding: '12px 14px',
              }}
            >
              <span style={{ fontSize: '15px', color: '#FAFAFA' }}>
                src/vanilla.ts
              </span>
              <span style={{ fontSize: '12px', color: '#F5A623' }}>origin</span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                border: '1px solid rgba(242,85,90,0.6)',
                borderRadius: '8px',
                backgroundColor: 'rgba(242,85,90,0.08)',
                padding: '12px 14px',
              }}
            >
              <span style={{ fontSize: '15px', color: '#FAFAFA' }}>
                src/react.ts
              </span>
              <span style={{ fontSize: '12px', color: '#F2555A' }}>D+1</span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                border: '1px solid rgba(242,85,90,0.45)',
                borderRadius: '8px',
                backgroundColor: 'rgba(242,85,90,0.06)',
                padding: '12px 14px',
              }}
            >
              <span style={{ fontSize: '15px', color: '#FAFAFA' }}>
                src/middleware/persist.ts
              </span>
              <span style={{ fontSize: '12px', color: '#F2555A' }}>D+2</span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                border: '1px solid rgba(43,212,150,0.45)',
                borderRadius: '8px',
                backgroundColor: 'rgba(43,212,150,0.06)',
                padding: '12px 14px',
              }}
            >
              <span style={{ fontSize: '15px', color: '#9A9FA9' }}>
                src/types.ts
              </span>
              <span style={{ fontSize: '12px', color: '#2BD496' }}>upstream</span>
            </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            paddingTop: '18px',
            fontSize: '14px',
            color: '#606570',
            fontFamily: 'ui-monospace, monospace',
          }}
        >
          <span>JS · TypeScript · Python</span>
          <span>Reverse BFS · Tarjan SCC</span>
          <span>Zero login · Zero guessed edges</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
