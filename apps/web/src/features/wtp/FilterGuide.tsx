import { useRef, useState } from 'react';
import { Ripples, WaterRoute } from '../process/WaterMotion.js';
import { FilterMedia } from './FilterMedia.js';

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
