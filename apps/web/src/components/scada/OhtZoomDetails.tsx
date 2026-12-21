import { memo } from 'react';

// Match the original 1380 × 378 instrument drawing. Leave the diffuse shadows,
// concrete grain, ambient light and reflections in the underlying artwork.
const finishes = {
  enamel: ['#0069ed', '#00c4ff', '#008fff', '#006ee4', '#003884'],
  cobalt: ['#022055', '#018ffa', '#00c9ff', '#007efa', '#0044af', '#001538'],
  blueFace: ['#41baff', '#008bff', '#0068de', '#002c93', '#001034'],
  satin: [
    '#221e1b',
    '#968779',
    '#fffdf4',
    '#c8c0b7',
    '#908579',
    '#413c39',
    '#151419',
  ],
  brushed: [
    '#524840',
    '#f0ebe6',
    '#fffefc',
    '#cabfb4',
    '#c2b7a9',
    '#948678',
    '#514842',
  ],
  stud: ['#80766c', '#fff', '#b6b6b4', '#534a46', '#13151b'],
  display: ['#172529', '#807d72', '#bdb4a0', '#9c8a70'],
  green: ['#002609', '#176d30', '#014e1a', '#002009'],
  plinth: ['#ada7a2', '#e8e3de', '#dad5d1', '#cecac5', '#696767'],
  stone: ['#c4bcb4', '#f8f5f0', '#e8ded3', '#ded3c7', '#b0a597'],
  ring: ['#746353', '#f8f7ef', '#e5ddd2', '#ae9d8b', '#443526'],
  shaft: [
    '#0056c7',
    '#0385ff',
    '#04caff',
    '#008efa',
    '#0070e5',
    '#058dfc',
    '#0057c9',
  ],
  wall: [
    '#736f69',
    '#d2d4d7',
    '#fff',
    '#eeeeee',
    '#eeeeee',
    '#ededed',
    '#fff',
    '#c7c8ca',
    '#696966',
  ],
  cage: ['#040f36', '#34518d', '#11205b', '#0a103a'],
} as const;
type Finish = keyof typeof finishes;
type Paint = (name: Finish) => string;

// The light drawing borrows concrete shading from the photograph underneath.
// On the dark canvas the same structure is lit with cool steel highlights.
const nightFinishes = {
  ...finishes,
  wall: [
    '#36516d',
    '#7896b0',
    '#9fb8cb',
    '#738da4',
    '#66829a',
    '#466480',
    '#294560',
  ],
  stone: ['#294059', '#a0b5c6', '#728da4', '#526e88', '#223b56'],
  ring: ['#34526e', '#c4d6e3', '#7695ad', '#4c6b85', '#1b304a'],
  plinth: ['#3d536d', '#91a8be', '#829ab0', '#516880', '#203850'],
  cage: ['#446ca2', '#92b9de', '#4577a9', '#234574'],
} as const;

function Finishes({
  prefix: p,
  paint: f,
  dark,
}: LayerProps & { dark: boolean }) {
  return (
    <defs>
      {Object.entries<readonly string[]>(dark ? nightFinishes : finishes).map(
        ([name, colors]) => {
          const vertical = [
            'enamel',
            'blueFace',
            'brushed',
            'stud',
            'display',
            'green',
            'ring',
            'cage',
          ].includes(name);
          return (
            <linearGradient
              key={name}
              id={p + name}
              x2={vertical ? 0 : 1}
              y2={vertical ? 1 : 0}
            >
              {colors.map((color, i) => (
                <stop
                  key={i}
                  offset={i / (colors.length - 1)}
                  stopColor={color}
                />
              ))}
            </linearGradient>
          );
        },
      )}
      <radialGradient id={p + 'gloss'} cx=".31" cy=".23" r=".8">
        <stop stopColor="#d2ffff" />
        <stop offset=".09" stopColor="#51d5ff" />
        <stop offset=".28" stopColor="#00aaff" />
        <stop offset=".65" stopColor="#0079f6" />
        <stop offset=".91" stopColor="#0048af" />
        <stop offset="1" stopColor="#002059" />
      </radialGradient>
      <linearGradient id={p + 'floor'} x2="0" y2="1">
        <stop stopColor="#fff" />
        <stop offset=".67" stopColor="#fff" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <g id={p + 'bolt'} strokeWidth=".25" stroke="#353335">
        <circle r="1.15" fill={f('stud')} />
        <path d="M-.6 0l.3-.56h.6l.3.56-.3.56h-.6Z" fill={f('satin')} />
      </g>
      <g id={p + 'collar'}>
        <ellipse
          rx="5.3"
          ry="17.3"
          fill={f('cobalt')}
          stroke="#14385b"
          strokeWidth=".4"
        />
        <ellipse
          cx="2"
          rx="4.4"
          ry="17"
          fill={f('blueFace')}
          stroke="#001741"
          strokeWidth=".5"
        />
        <path d="M2 -11H8V11H2C-2 10-2-10 2-11Z" fill={f('enamel')} />
        <path
          d="M1 -10C-1 -4 -1 5 1 10"
          stroke="#00358e"
          strokeWidth=".75"
          fill="none"
        />
        {[-13, -6, 7, 13].map((y) => (
          <use
            key={y}
            href={'#' + p + 'bolt'}
            x={Math.abs(y) > 10 ? 2 : -1.4}
            y={y}
          />
        ))}
      </g>
      <g id={p + 'support'}>
        <path
          d="M-16 20H6L17 18.5V30L6 31H-16Z"
          fill={f('plinth')}
          stroke="#8b837d"
          strokeWidth=".3"
        />
        <path d="M6 20L17 18.5V30L6 31Z" fill="#292f32" opacity=".46" />
        <path d="M-16 20L-7 18.3H17L6 20Z" fill="#e6e1dc" />
        <path
          d="M-9 19.5V18L-6 17L-4 11H5L7 17L10 18V19.5Z"
          fill={f('satin')}
          stroke="#211e1e"
          strokeWidth=".55"
        />
        <path d="M-4 16H5V19H-4Z" fill="#121417" />
        <ellipse cx="-4" rx="5" ry="16.9" fill={f('satin')} />
        <path d="M-11.5 -11H-5C-2-7-2 7-5 11H-11.5Z" fill={f('enamel')} />
        <path
          d="M-4 -16.5C-9 -11 -9 11 -4 16.5"
          fill="none"
          stroke={f('stud')}
          strokeWidth="1.9"
        />
        <ellipse rx="5" ry="17.1" fill={f('satin')} />
        <use href={'#' + p + 'collar'} x="4" />
        {[-12, -6, 6, 13].map((y) => (
          <use
            key={y}
            href={'#' + p + 'bolt'}
            x={Math.abs(y) > 10 ? -6 : -8}
            y={y}
          />
        ))}
      </g>
    </defs>
  );
}

interface LayerProps {
  prefix: string;
  paint: Paint;
}
function FlowMeter({ prefix: p, paint: f }: LayerProps) {
  return (
    <g data-oht-zoom="ft">
      <ellipse cx="221" cy="321.5" rx="7.5" ry="16.7" fill={f('cobalt')} />
      <ellipse cx="252.5" cy="321.5" rx="5.5" ry="14.7" fill={f('cobalt')} />
      <path d="M214 310.5H254V332.5H214Z" fill={f('enamel')} />
      <use
        href={'#' + p + 'collar'}
        transform="translate(216 321.5) scale(-1 1)"
      />
      <use
        href={'#' + p + 'collar'}
        transform="translate(256 321.5) scale(1 .87)"
      />
      <path
        d="M220 311Q230 307 236 307T252 310V332Q239 338 220 332Z"
        fill={f('enamel')}
      />
      <ellipse
        cx="238"
        cy="321.5"
        rx="13.5"
        ry="13.1"
        fill={'url(#' + p + 'gloss)'}
      />
      <path d="M231 311V300H245V311" fill={f('cobalt')} />
      <path
        d="M231 308Q237 309 245 308L247 312Q237 310 230 312Z"
        fill="#007fe7"
      />
      <rect
        x="229"
        y="298"
        width="18"
        height="4"
        rx="1.4"
        fill={f('blueFace')}
      />
      <rect
        x="225"
        y="294"
        width="26"
        height="5.8"
        rx="1.6"
        fill={f('satin')}
      />
      <rect
        x="225"
        y="297.8"
        width="26"
        height="2"
        rx=".8"
        fill={f('blueFace')}
      />
      <path d="M232 289H244V295H232Z" fill={f('cobalt')} />
      {[228, 248].map((x) => (
        <use key={x} href={'#' + p + 'bolt'} x={x} y="295" />
      ))}
      <rect
        x="214.7"
        y="269"
        width="8.5"
        height="13.2"
        rx="3.5"
        fill={f('cobalt')}
      />
      <rect
        x="220"
        y="262"
        width="36"
        height="28"
        rx="2.9"
        fill={f('blueFace')}
        stroke="#0757a7"
        strokeWidth=".5"
      />
      <path
        d="M253 263L259 265V281L253 282Z"
        fill={f('satin')}
        stroke="#182339"
        strokeWidth=".4"
      />
      <path
        d="M220 268L223 263H249"
        fill="none"
        stroke="#72d8ff"
        strokeWidth=".7"
      />
      {[223, 251.5].flatMap((x) =>
        [265, 288].map((y) => (
          <circle
            key={x + '-' + y}
            cx={x}
            cy={y}
            r="1.25"
            fill="#031637"
            stroke="#1771bf"
            strokeWidth=".33"
          />
        )),
      )}
      <ellipse cx="237" cy="276.3" rx="14.5" ry="15.1" fill={f('blueFace')} />
      <circle
        cx="235.3"
        cy="275.7"
        r="11.8"
        stroke="#003572"
        strokeWidth="1.1"
        fill={f('display')}
      />
      <rect
        x="229"
        y="270.8"
        width="12.8"
        height="8.3"
        rx=".7"
        fill="#099bd1"
        stroke="#457584"
        strokeWidth=".4"
      />
      <path d="M229.5 271H241V272H229.5Z" fill="#59c4e6" />
      <path d="M230 268H240" stroke="#f5eacc" strokeWidth="1.35" />
      {[232, 235.3, 238.6].map((cx) => (
        <circle key={cx} cx={cx} cy="282" r=".85" fill="#455455" />
      ))}
      <path
        d="M223 275A12.5 12.5 0 0 1 241 264"
        fill="none"
        stroke="#46c6ff"
        strokeWidth=".52"
      />
    </g>
  );
}

function ChlorineMeter({ prefix: p, paint: f }: LayerProps) {
  return (
    <g data-oht-zoom="cl">
      <path
        d="M489 341H520L526 340V351L520 353H489Z"
        fill={f('plinth')}
        stroke="#827d7a"
        strokeWidth=".28"
      />
      <path d="M520 341L526 340V351L520 353Z" fill="#3c3e3e" opacity=".65" />
      <path d="M500 331H513V341H500Z" fill={f('satin')} />
      <rect
        x="495"
        y="310.5"
        width="25"
        height="21.8"
        rx="2"
        fill={f('brushed')}
        stroke="#595148"
        strokeWidth=".48"
      />
      {[496, 518].map((x) => (
        <g key={x}>
          <rect
            x={x - 1.86}
            y="306.8"
            width="3.72"
            height="30.1"
            rx="1.1"
            fill={f('satin')}
          />
          <path
            d="M-1 336H1V339H2V341H-2V339H-1Z"
            transform={'translate(' + x + ' 0)'}
            fill={f('satin')}
          />
          {[308, 335, 339.7].map((y) => (
            <use key={y} href={'#' + p + 'bolt'} x={x} y={y} />
          ))}
        </g>
      ))}
      <path d="M500.5 311V299H513V311" fill={f('satin')} />
      <rect x="496" y="294" width="22" height="6.5" rx="2" fill={f('satin')} />
      <path d="M497 297H517M498 300H516" stroke="#504234" strokeWidth=".6" />
      <path d="M500 289H513V295H500Z" fill={f('green')} />
      <rect
        x="490"
        y="260"
        width="35.5"
        height="25"
        rx="1.2"
        fill={f('satin')}
        stroke="#1e1713"
        strokeWidth=".55"
      />
      <rect
        x="492"
        y="258"
        width="31"
        height="31"
        rx="1"
        fill={f('green')}
        stroke="#063414"
        strokeWidth=".45"
      />
      <rect
        x="494.4"
        y="260"
        width="26"
        height="25.8"
        rx=".55"
        fill="#100f0b"
      />
      <rect
        x="498.2"
        y="262.1"
        width="17.9"
        height="17.5"
        rx=".45"
        fill="#d2e4dc"
        stroke="#867f74"
        strokeWidth=".65"
      />
      <path d="M499 263H515V269L499 272Z" fill="white" opacity=".35" />
      <path
        d="M501 265H502M505 265H508M512 265H513M501 278H502M512 278H513M504 283H510"
        stroke="#797569"
        strokeWidth=".7"
      />
      {[496, 518.7].flatMap((x) =>
        [263, 280].map((y) => (
          <circle key={x + '-' + y} cx={x} cy={y} r=".6" fill="#c0b7a4" />
        )),
      )}
    </g>
  );
}
// The outlet passes behind the front pier and the safety cage.
// Keep the necks aligned with the animated paths in OHTDetailProcess.
function Pipes({
  prefix: p,
  paint: f,
  hasFlowMeter,
}: LayerProps & { hasFlowMeter: boolean }) {
  return (
    <g data-oht-zoom="pipes">
      <path
        d="M33 310.5H669V332.5H33Q28 332.5 28 321.5T33 310.5Z M770 310.5H792V332.5H770Z M808 310.5H1344Q1350 310.5 1350 321.5T1344 332.5H808Z"
        fill={f('enamel')}
      />
      <path d="M30 313H111" stroke="white" strokeWidth="1.35" />
      <path
        d="M31 313.9H669M835 313.9H1348"
        stroke="#8edfff"
        strokeWidth=".55"
        opacity=".55"
      />
      {[false, true].map((out) => (
        <g
          key={String(out)}
          transform={out ? 'translate(1442 0) scale(-1 1)' : undefined}
        >
          <path
            d={out ? 'M672 315H692V328H672Z' : 'M669 315H692V328H669Z'}
            fill={f('enamel')}
          />
          <path
            d="M690 185H713.5V307Q713.5 330 690 332.5V315Q691 315 691 305V185Z"
            fill={f('shaft')}
          />
          <path
            d="M690 315Q695 315 695 305V207"
            stroke="#00baff"
            strokeWidth="1.6"
            fill="none"
          />
          <path
            d="M690 331Q712 327 712 306V206"
            stroke="#00408b"
            strokeWidth="2.45"
            fill="none"
            opacity=".54"
          />
          <path d="M691 197H713L714 205Q702 208 690 205Z" fill={f('shaft')} />
          <path
            d="M690 205Q702 207 714 205"
            stroke="#004ab1"
            strokeWidth=".8"
            fill="none"
          />
          {[692, 696, 706, 711].map((x) => (
            <circle key={x} cx={x} cy="204.1" r=".8" fill="#b1efff" />
          ))}
        </g>
      ))}
      <use href={'#' + p + 'support'} transform="translate(122 321.5)" />
      <use href={'#' + p + 'support'} transform="translate(292 321.5)" />
      <use
        href={'#' + p + 'support'}
        transform="translate(978 321.5) scale(-1 1)"
      />
      <use
        href={'#' + p + 'support'}
        transform="translate(1282 321.5) scale(-1 1)"
      />
      {hasFlowMeter && <FlowMeter prefix={p} paint={f} />}
      <ChlorineMeter prefix={p} paint={f} />
    </g>
  );
}

function Tower({ paint: f, dark }: LayerProps & { dark: boolean }) {
  return (
    <g data-oht-zoom="tower">
      {dark && (
        <g>
          <path d="M681 185H762V353H681Z" fill={f('stone')} />
          <path
            d="M637 191Q720 169 805 191V209Q720 227 637 209Z"
            fill="#263c52"
          />
        </g>
      )}
      <g strokeWidth=".38" stroke={dark ? '#355067' : '#897f75'}>
        {[
          [633, 18],
          [670, 19],
          [752, 18],
          [786, 21],
        ].map(([x, w], i) => (
          <g key={x}>
            <rect
              x={x}
              y="198"
              width={w}
              height="153"
              fill={f('stone')}
              fillOpacity={dark ? 1 : i === 0 || i === 3 ? 0.36 : 0.59}
            />
            <path
              d={`M${x + 1.5} 204V346`}
              stroke="white"
              strokeWidth=".67"
              opacity=".8"
            />
            <path
              d={`M${x - 3} 354V351H${x}V349H${x + w}V351H${x + w + 3}V354Z`}
              fill={f('stone')}
            />
          </g>
        ))}
        <path
          d="M626 199Q722 170 812 198L811 211Q722 179 627 211Z"
          fill={f('ring')}
        />
        <path
          d="M627 203Q721 171 812 202"
          stroke="#eee7de"
          strokeWidth="1.2"
          fill="none"
        />
      </g>
      <path
        d="M633 91Q721 63 808 90V196Q720 178 633 196Z"
        fill={f('wall')}
        opacity=".97"
      />
      <path d="M633 192V89M808 90V193" stroke="#675f59" strokeWidth=".68" />
      {/* The roof follows the asymmetric profile underneath the LT leader. */}
      <path
        d="M626 94Q637 74 688 68Q718 58 731 58Q761 59 809 79V91Q725 69 626 99Z"
        fill={f('ring')}
      />
      <path
        d="M626 96Q650 76 688 75H776Q798 79 809 86"
        fill="none"
        stroke="#423a31"
        strokeWidth="2.4"
      />
      <path
        d="M631 90Q666 69 699 69H767L798 78"
        fill="none"
        stroke="#fff"
        strokeWidth="1.2"
        opacity=".86"
      />
      <path d="M682 67Q730 56 777 67Q732 61 682 67Z" fill="#148acc" />
      <path
        d="M731.7 24V15Q731.7 11.5 735 11.5H777"
        fill="none"
        stroke="#2d95fb"
        strokeWidth="2.4"
      />
      <g stroke="#003980" strokeWidth=".42">
        <path d="M719 58L721 52V34H742V52L745 58Z" fill={f('cobalt')} />
        <ellipse cx="732" cy="36" rx="15.2" ry="4.7" fill="#001530" />
        <path d="M721 52V36C723 33 739 33 742 36V52Z" fill={f('cobalt')} />
        <rect x="728" y="21" width="7" height="7" rx="2" fill={f('blueFace')} />
        <path d="M718 33Q731 16 746 33Z" fill={f('cobalt')} />
        <path
          d="M717 36V31Q732 28 746 31V36Q732 27 717 36Z"
          fill={f('cobalt')}
        />
        <rect
          x="718.5"
          y="53"
          width="26"
          height="3.7"
          rx="1"
          fill={f('cobalt')}
        />
      </g>
      <g
        fill="none"
        stroke={dark ? '#8cbae9' : '#152b68'}
        strokeLinejoin="round"
      >
        {[0, 9, 13.5].map((dy) => (
          <path
            key={dy}
            d="M627 78C629 53 722 33 788 52"
            transform={'translate(0 ' + dy + ')'}
            strokeWidth=".87"
          />
        ))}
        {[
          [628, 73, 91],
          [632, 69, 89],
          [639, 63, 85],
          [655, 55, 79],
          [676, 49, 73],
          [700, 45, 72],
          [730, 44, 72],
          [759, 46, 72],
          [782, 50, 75],
        ].map(([x, y, b]) => (
          <path key={x} d={`M${x} ${y}V${b}l1.2 1`} strokeWidth="1.14" />
        ))}
        <path
          d="M627 77L627 95M788 52V76M628 200V177L633 171M628 184L634 179M628 190L634 185"
          strokeWidth="1"
        />
      </g>
      <g fill="none" strokeWidth="1" stroke="#44372c">
        {Array.from({ length: 10 }, (_, i) => (
          <path
            key={i}
            d={`M${644 + i * 16} ${186 + (i - 4.8) ** 2 * 0.32}l1 .3`}
          />
        ))}
      </g>
    </g>
  );
}

// The left ladder is in front of the live water surface.
export const OhtLadderDetail = memo(function OhtLadderDetail() {
  return (
    <g data-oht-zoom="ladder" fill="none" stroke="#524539" strokeWidth=".85">
      <path d="M634 91V196M648 86V195" />
      <path d="M635 91V195M649 86V190" stroke="#c8c5bc" strokeWidth=".58" />
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d={`M633 ${99 + i * 13}l8 -5 7 4 M634 ${92 + i * 13}l5 -1`}
        />
      ))}
    </g>
  );
});

export const OhtZoomDetails = memo(function OhtZoomDetails({
  id,
  hasFlowMeter,
  dark = false,
}: {
  id: string;
  hasFlowMeter: boolean;
  dark?: boolean;
}) {
  const prefix = 'ohtDetail_' + id + '_';
  const paint: Paint = (name) => 'url(#' + prefix + name + ')';
  return (
    <>
      <Finishes prefix={prefix} paint={paint} dark={dark} />
      {dark ? (
        <g fill="#020c19">
          <defs>
            <radialGradient id={prefix + 'shadow'}>
              <stop stopColor="#020817" stopOpacity=".9" />
              <stop offset="1" stopColor="#020817" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse
            cx="690"
            cy="353"
            rx="680"
            ry="9"
            fill={'url(#' + prefix + 'shadow)'}
          />
          <ellipse
            cx="721"
            cy="353"
            rx="158"
            ry="15"
            fill={'url(#' + prefix + 'shadow)'}
          />
          {[122, 292, 508, 978, 1282].map((x) => (
            <ellipse key={x} cx={x} cy="353" rx="26" ry="2.3" opacity=".65" />
          ))}
        </g>
      ) : (
        <g data-oht-photo-mask="" fill="white">
          {/* Hide the low-resolution edges of the light photograph at zoom. */}
          <path d="M612 0H794V75H836V338H809V94H633V210H612Z" />
          <path d="M24 303H630V339H24Z M835 302H1351V339H835Z" />
          <path d="M212 271Q214 257 221 258H258Q264 260 264 275V337H212Z M487 270Q487 256 494 256H521Q528 256 528 270V337H487Z" />
          <path
            d="M102 301H142V348H102Z M274 301H310V348H274Z M487 301H527V348H487Z M959 301H996V348H959Z M1262 301H1302V348H1262Z"
            fill={'url(#' + prefix + 'floor)'}
          />
        </g>
      )}
      <Tower prefix={prefix} paint={paint} dark={dark} />
      <Pipes prefix={prefix} paint={paint} hasFlowMeter={hasFlowMeter} />
      <g data-oht-zoom="cage">
        <path
          d="M807 98H831M807 197H831M807 304H831"
          stroke={dark ? '#638dbb' : '#182d57'}
          strokeWidth="1.45"
        />
        {[812, 815, 824, 829].map((x) => (
          <rect
            key={x}
            x={x}
            y="97"
            width="1.45"
            height="254"
            rx=".45"
            fill={dark ? '#79a7d7' : '#142c66'}
            stroke="#061533"
            strokeWidth=".42"
          />
        ))}
        {Array.from({ length: 14 }, (_, i) => (
          <g key={i} transform={'translate(820 ' + (101 + i * 18.7) + ')'}>
            <path
              d="M-6 0H5M-6 9H5"
              stroke={dark ? '#8cb3d5' : '#15264c'}
              strokeWidth="1.15"
            />
            <ellipse
              cy="5"
              rx="9.8"
              ry="2.65"
              stroke={dark ? '#5689c3' : '#13235e'}
              strokeWidth="1.07"
              fill="none"
            />
            <path
              d="M-10 5Q-9 10 10 6"
              stroke="#6179ad"
              strokeWidth=".47"
              fill="none"
            />
          </g>
        ))}
        <rect
          x="810"
          y="347"
          width="22"
          height="3"
          rx="1"
          fill={paint('cage')}
        />
      </g>
    </>
  );
});
