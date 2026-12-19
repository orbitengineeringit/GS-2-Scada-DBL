import { memo, useId, useRef, useState } from 'react';
import { Ripples, WaterRoute } from '../process/WaterMotion.js';
import './filterMedia.css';

export const FilterMedia = memo(function FilterMedia({
  wash = false,
}: {
  wash?: boolean;
}) {
  const key = 'bed' + useId().replace(/[^a-z0-9]/gi, '');
  return (
    <svg
      viewBox="0 0 100 25"
      width="100%"
      height="100%"
      preserveAspectRatio="none"
      overflow="visible"
      pointerEvents="none"
      data-filter-media=""
    >
      <title>Illustrative sand, support gravel and underdrain</title>
      <defs>
        <pattern id={key} width="21" height="11" patternUnits="userSpaceOnUse">
          <rect width="21" height="11" fill="#caa367" />
          {Array.from({ length: 100 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 13.72) % 21}
              cy={(i * i * 0.39) % 11}
              r={0.16 + (i % 5) * 0.078}
              fill={
                ['#ffe7ad', '#996937', '#e0bb7b', '#85562d', '#fff3d4'][i % 5]
              }
            />
          ))}
        </pattern>
        <linearGradient id={key + 'rock'} x2="0" y2="1">
          <stop stopColor="#ddd4bb" />
          <stop offset=".42" stopColor="#928a79" />
          <stop offset="1" stopColor="#484945" />
        </linearGradient>
      </defs>
      <rect
        y={wash ? -4 : 0}
        width="100"
        height={wash ? 16 : 12}
        fill={'url(#' + key + ')'}
      />
      <rect y="12" width="100" height="9" fill="#595853" />
      {[0, 1, 2].map((j) =>
        Array.from({ length: [32, 24, 18][j] }, (_, i) => {
          const w = 100 / [32, 24, 18][j];
          return (
            <ellipse
              key={i}
              cx={(i + 0.5) * w}
              cy={[13, 15.6, 18.8][j]}
              rx={w * 0.49}
              ry={1 + j * 0.44}
              fill={'url(#' + key + 'rock)'}
              stroke="#484039"
              strokeWidth=".16"
              transform={`rotate(${((i * 17) % 32) - 16} ${(i + 0.5) * w} ${[13, 15.6, 18.8][j]})`}
            />
          );
        }),
      )}
      <rect y="21" width="100" height="4" fill="#344f63" />
      <path d="M0 23H100" stroke="#76d6e6" strokeWidth="1.6" />
      {Array.from({ length: 10 }, (_, i) => (
        <path
          key={i}
          d={`M${5 + i * 10} 23v-2m-2 0h4`}
          stroke="#d9eff3"
          strokeWidth=".85"
        />
      ))}
    </svg>
  );
});

export function FilterGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const wash = step === 1;
  const air = step === 2;
  return (
    <>
      <button
        className="media-open"
        type="button"
        onClick={() => {
          setStep(0);
          dialog.current?.showModal();
        }}
      >
        Filter demo
      </button>
      <dialog
        ref={dialog}
        className="media-guide"
        aria-label="Filter process simulation"
        onCancel={(e) => e.stopPropagation()}
        onClose={(e) => e.stopPropagation()}
      >
        <div className="media-controls">
          <strong>DEMO / SIMULATION</strong>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close ×
          </button>
        </div>
        <h3>Sand filter cross-section</h3>
        <div className="media-controls">
          {['Filtration', 'Backwash', 'Air scour'].map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={step === i}
              onClick={() => setStep(i)}
            >
              {name}
            </button>
          ))}
        </div>
        <svg
          viewBox="0 0 520 325"
          role="img"
          aria-label={
            air
              ? 'Air bubbles agitate the media in this simulation'
              : wash
                ? 'Water rises through expanded sand and carries solids to the wash trough'
                : 'Water passes down through sand and support gravel to the underdrain'
          }
        >
          <defs>
            <linearGradient id="guideWash" x2="0" y2="1">
              <stop stopColor={wash ? '#98734d' : '#5daba9'} />
              <stop offset="1" stopColor={wash ? '#aad1c9' : '#b4e9e6'} />
            </linearGradient>
          </defs>
          <path
            d="M25 36V286H318V36"
            stroke="#76899a"
            strokeWidth="12"
            fill="none"
          />
          <rect
            x="31"
            y={wash ? 57 : 85}
            width="281"
            height={wash ? 223 : 195}
            fill="url(#guideWash)"
          />
          <Ripples x={31} y={wash ? 57 : 85} width={281} depth={12} />
          <svg x="31" y="170" width="281" height="110" overflow="visible">
            <FilterMedia wash={wash} />
          </svg>
          {air ? (
            <svg
              x="31"
              y="86"
              width="281"
              height="146"
              overflow="hidden"
              pointerEvents="none"
            >
              {Array.from({ length: 84 }, (_, i) => (
                <circle
                  key={i}
                  cx={10 + ((i * 67) % 259)}
                  cy={142}
                  r={1.4 + (i % 4) * 0.65}
                  stroke="#efffff"
                  fill="#a2eafb"
                  fillOpacity=".38"
                  className="media-air"
                  style={{ animationDelay: -(i % 29) * 0.1 + 's' }}
                />
              ))}
            </svg>
          ) : (
            Array.from({ length: wash ? 72 : 32 }, (_, i) => (
              <circle
                key={i}
                cx={40 + ((i * 47) % 264)}
                cy={wash ? 151 : 96 + (i % 7)}
                r={(wash ? 1 : 0.65) + (i % 4) * 0.36}
                fill={i % 3 ? '#76512e' : '#cda071'}
                className={wash ? 'media-fines' : 'media-deposit'}
                style={{ animationDelay: -(i % 23) * 0.12 + 's' }}
              />
            ))
          )}
          <path
            d="M31 56h61v13H31"
            fill="#758a98"
            stroke="#455561"
            strokeWidth="2"
          />
          {wash && (
            <WaterRoute d="M101 58H9" moving size={8} evidence="simulation" />
          )}
          {!wash && !air && (
            <WaterRoute
              d="M12 31H159Q171 31 171 43V94"
              moving
              size={10}
              evidence="simulation"
            />
          )}
          {!air &&
            [119, 175, 231, 287].map((x) => (
              <g key={x} transform={`translate(${x} 0)`}>
                <g className={wash ? 'media-rise' : 'media-fall'}>
                  <path
                    d={
                      wash
                        ? 'M0 139V94m-8 9 8-9 8 9'
                        : 'M0 106V151m-8-9 8 9 8-9'
                    }
                    stroke="#ebffff"
                    strokeWidth="4"
                    fill="none"
                    strokeLinecap="round"
                  />
                </g>
              </g>
            ))}
          {!air && (
            <WaterRoute
              d="M172 271V303H310"
              size={11}
              moving
              reverse={wash}
              evidence="simulation"
            />
          )}
          <g fontSize="15" fontWeight="600" fill="currentColor">
            {(air
              ? [
                  'Wash trough',
                  'Air bubbles',
                  'Sand',
                  'Support gravel',
                  'Underdrain',
                  'Air scour demo',
                ]
              : [
                  wash ? 'Wash overflow' : 'Clarified inlet',
                  wash ? 'Lifted solids' : 'Suspended solids',
                  wash ? 'Expanded sand' : 'Sand',
                  'Support gravel',
                  'Underdrain',
                  wash ? 'Wash water in' : 'Filtrate out',
                ]
            ).map((v, i) => (
              <text key={v} x="333" y={[61, 119, 187, 242, 276, 310][i]}>
                {v}
              </text>
            ))}
          </g>
        </svg>
        <p>
          {air
            ? 'Air rising through the filter media loosens trapped solids.'
            : wash
              ? 'Upward flow loosens the sand and carries trapped particles to the overflow.'
              : 'Water passes through sand and gravel into the collection pipes.'}
        </p>
        <small>
          Illustrative media and colours. Live wash status per bed is
          unavailable.
        </small>
      </dialog>
    </>
  );
}
