import { Convey } from './Convey.js';
import { DrawIn, SurfaceWake } from '../process/FluidDetails.js';
import { Circulation } from './Circulation.js';
import { Joint } from './WtpEquipment.js';
import { ImpellerWindow, WaterRoute } from '../process/WaterMotion.js';
import { SludgeDetail } from "./SludgeDetail.js";
import { useLiveTelemetryStore } from "../live/useLiveTelemetry.js";
import { useNavigate } from 'react-router-dom';
import { ChemicalHouse, FilterSection, Bed } from "./WtpSections.js";
import { useContext, useId, useMemo } from "react";
import type { WtpLiveState, WtpSignalId } from "@dbl-scada/contracts";
import {
  SceneData,
  MaterialDefs,
  PumpRoute, useActiveFilterColumn,
  Pipe,
  Pump,
  Tank,
  Water,
  Strip,
  Readout,
  Hit,
  slot,
  useMaterial,
  useDrive,
  useReading,
  useLevelPercent,
} from "./WtpEquipment.js";
import { Clarifier, Blower, FilterBank, filterLeftEdges } from "./WtpUnits.js";
import { equipmentReading, signalZone, type WtpZone } from "./wtpReadings.js";

function PipeFitting({
  x,
  y,
  vertical = false,
  handwheel = false,
}: {
  x: number;
  y: number;
  vertical?: boolean;
  handwheel?: boolean;
}) {
  const paint = useMaterial();
  const enamelId = useId().replace(/[^a-z0-9]/gi, "") + "valve-enamel";
  const enamel = `url(#${enamelId})`;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${vertical ? 90 : 0})`}
      pointerEvents="none"
      aria-hidden="true"
    >
      {handwheel ? (
        <>
          <defs>
            <linearGradient id={enamelId} x2="0" y2="1">
              <stop stopColor="#6babea" />
              <stop offset=".17" stopColor="#2469d2" />
              <stop offset=".44" stopColor="#1451c2" />
              <stop offset=".75" stopColor="#052b94" />
              <stop offset="1" stopColor="#071f59" />
            </linearGradient>
          </defs>
          <path
            d="M-10 4h24"
            stroke="#20394e"
            strokeWidth="8"
            strokeOpacity=".28"
            strokeLinecap="round"
          />
          <path
            d="M-8-4Q-4-6 0-5l6 1q5 0 5 4v4q0 2-3 3H-7q-2-1-2-3v-6Z"
            fill={enamel}
            stroke="#163f75"
            strokeWidth=".7"
          />
          <path
            d="M-7-3h13l3 1M-6 4h13"
            fill="none"
            stroke="#cde9ff"
            strokeWidth=".85"
            strokeOpacity=".74"
            strokeLinecap="round"
          />
          <path
            d="M-11-5.5h3v12h-3q-1-6 0-12Zm21 .6h3q1 5 0 11h-3Z"
            fill={paint("steel")}
            stroke="#556675"
            strokeWidth=".55"
          />
          <path
            d="M-12-3h4m-4 8h4m17-8h5m-5 7.5h5"
            stroke="#d6dde1"
            strokeWidth=".85"
          />
          <path
            d="M-4-5v-4l1-4h7l1 4v4Z"
            fill={enamel}
            stroke="#183b79"
            strokeWidth=".7"
          />
          <path
            d="M-5-12h11v2h-11Z"
            fill={paint("steel")}
            stroke="#536775"
            strokeWidth=".65"
          />
          <path
            d="M-4-12h-7q-2 0-2-2v-2h9Z"
            fill={paint("steel")}
            stroke="#54616a"
            strokeWidth=".65"
          />
          <path
            d="M-13-14h9v3h-9Z"
            fill="#303f50"
            stroke="#5e6c76"
            strokeWidth=".6"
          />
          <path
            d="M-3-12l.5-8h5l.5 8Z"
            fill={paint("aluminium")}
            stroke="#273e62"
            strokeWidth=".8"
          />
          <path
            d="M-11-23q11 2.7 22 0v3.5q-11 2.5-22 0Z"
            fill={enamel}
            stroke="#1a4088"
            strokeWidth=".65"
          />
          <ellipse
            cy="-23"
            rx="10.9"
            ry="1.9"
            fill={enamel}
            stroke="#78b8f3"
            strokeWidth=".65"
          />
          <path
            d="M-8-23.6q8-1 15-.1"
            fill="none"
            stroke="#c7e9ff"
            strokeWidth=".75"
            opacity=".91"
          />
        </>
      ) : (
        <>
          <rect
            x="-8"
            y="-7"
            width="16"
            height="14"
            rx="3"
            fill={paint("blue")}
            stroke="#495e73"
          />
          {[-9, 7].map((offset) => (
            <g key={offset}>
              <rect
                x={offset}
                y="-9"
                width="3"
                height="18"
                rx="1"
                fill={paint("steel")}
                stroke="#626c72"
                strokeWidth=".7"
              />
              <path
                d={`M${offset - 1} -6h5m-5 12h5`}
                stroke="#5d6462"
                strokeWidth="2"
              />
            </g>
          ))}
          <path d="M-3-7h6v-6h-6z" fill={paint("aluminium")} stroke="#526372" />
          <rect
            x="-8"
            y="-15"
            width="16"
            height="4"
            rx="1.8"
            fill={paint("blue")}
          />
        </>
      )}
    </g>
  );
}

const inletPumps = [108, 176, 244, 312];

const inletFoamCrests = [
  {
    x: 64,
    y: 17,
    width: 35,
    plume: "M-15 1q7 2 11 0t7 1m-8 2q4 0 7 2m-6-5q1-3-.5-5m14 4q3-1 5-3",
  },
  {
    x: 141,
    y: 17,
    width: 32,
    plume: "M-14-2q6 3 12 1m0 2q4 1 11-3m-9 5q-2 2-8 3m8-5q4-5 6-10",
  },
  {
    x: 218,
    y: 17,
    width: 38,
    plume: "M-17 0q7-3 12-.5t12 0m-7 2q-2 2-1 5m1-6q3-5 5-8m-2 9q7 0 13 3",
  },
].map(({ x, y, width, plume }, index) => {
  const flecks: string[] = [];
  const glints: string[] = [];
  for (let i = 0; i < 104; i++) {
    const across = ((i * 73 + index * 11) % 109) / 54 - 1;
    const spread = 1 - Math.abs(across) * 0.62;
    const reach = Math.sign(across) * Math.pow(Math.abs(across), 1.38) * width;
    const depth = ((i * 67 + index * 29) % 113) / 112;
    const crest =
      (depth * depth * 22 - 4) * spread + Math.sin(reach * 0.31) * 1.6;
    const length = (0.6 + ((i * 37) % 13) / 7) * (0.63 + spread * 0.37);
    const rise = (((i * 17) % 9) - 4) * 0.11;
    (i % 4 === 0 ? glints : flecks).push(
      `M${reach.toFixed(2)} ${crest.toFixed(2)}q${(length / 2).toFixed(2)} ${rise.toFixed(2)} ${length.toFixed(2)} 0`,
    );
  }
  return {
    x,
    y,
    width,
    plume,
    flecks: flecks.join(""),
    glints: glints.join(""),
  };
});

function InletBasin() {
  const { number: inletFlow } = useReading("inlet_flow_m3h");
  const displayedLevel = useLevelPercent("inlet_level_pct");
  const finishId = useId().replace(/[^a-z0-9]/gi, "") + "inlet";
  const paint = useMaterial();
  const basin = { x: 65, y: 117, w: 287, h: 72 };
  const innerX = basin.x + 8;
  const innerWidth = basin.w - 16;
  const openingTop = basin.y + 5;
  const openingScale = 0.79;
  const waterDepth = basin.h - 12;
  const floor = openingTop + waterDepth * openingScale;
  const waterHeight = (waterDepth * (displayedLevel ?? 0)) / 100;
  const waterline = waterDepth - waterHeight;
  const waterPlane = `translate(${innerX} ${openingTop}) scale(1 ${openingScale})`;
  const agitated = inletFlow !== null && inletFlow > 0 && displayedLevel !== null;

  return (
    <g>
      <defs>
        <linearGradient id={finishId + "-depth"} x2="0" y2="1">
          <stop stopColor="#436474" stopOpacity=".78" />
          <stop offset=".2" stopColor="#435f6b" stopOpacity=".66" />
          <stop offset=".29" stopColor="#075875" stopOpacity=".22" />
          <stop offset=".56" stopColor="#005478" stopOpacity=".44" />
          <stop offset=".76" stopColor="#005579" stopOpacity=".49" />
          <stop offset="1" stopColor="#004b70" stopOpacity=".61" />
        </linearGradient>
        <linearGradient id={finishId + "-submerged-leg"}>
          <stop stopColor="#0c5b7d" />
          <stop offset=".24" stopColor="#51b9da" />
          <stop offset=".45" stopColor="#c3f1fb" />
          <stop offset=".68" stopColor="#197ea5" />
          <stop offset="1" stopColor="#074d6e" />
        </linearGradient>
        <radialGradient id={finishId + "-foam"}>
          <stop stopColor="#a6f2ff" stopOpacity=".64" />
          <stop offset=".38" stopColor="#69e0f4" stopOpacity=".35" />
          <stop offset="1" stopColor="#32bddb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={finishId + "-coping"} x2="0" y2="1">
          <stop stopColor="#c3d2d7" />
          <stop offset=".075" stopColor="#fffcf6" />
          <stop offset=".205" stopColor="#eceeee" />
          <stop offset=".29" stopColor="#80919a" />
          <stop offset=".56" stopColor="#74828d" />
          <stop offset=".72" stopColor="#8e999f" />
          <stop offset="1" stopColor="#63717c" />
        </linearGradient>
        <linearGradient id={finishId + "-pier"} x2="0" y2="1">
          <stop stopColor="#e4ded1" />
          <stop offset=".29" stopColor="#c6c1b5" />
          <stop offset=".33" stopColor="#a49d91" />
          <stop offset=".8" stopColor="#95918a" />
          <stop offset="1" stopColor="#8c8a82" />
        </linearGradient>
      </defs>
      <Hit id="inlet_level_pct">
        <rect
          x={basin.x + 3}
          y={floor - 6}
          width={basin.w - 1}
          height="22"
          rx="3"
          fill="#3a4b58"
          opacity=".34"
          filter={paint("cast-shadow")}
        />
        <image
          href="/assets/wtp-inlet-frame.webp"
          x={basin.x}
          y={basin.y}
          width={basin.w}
          height={basin.h}
          preserveAspectRatio="none"
        />
        <g transform={waterPlane}>
          <Water
            x={0}
            y={0}
            w={innerWidth}
            h={waterDepth}
            id="inlet_level_pct"
          />
        </g>
        <rect
          x={basin.x + 1}
          y={floor}
          width={basin.w - 2}
          height="17"
          fill={`url(#${finishId}-coping)`}
        />
        {[basin.x, innerX + innerWidth].map((x) => (
          <g key={x}>
            <rect
              x={x + 0.8}
              y={openingTop}
              width="7.5"
              height={floor - openingTop + 4}
              fill={`url(#${finishId}-pier)`}
              stroke="#6a6a66"
              strokeWidth=".55"
            />
            <path
              d={`M${x + 1.1} ${openingTop + 1}v${floor - openingTop + 1}`}
              stroke="#f3eee1"
              strokeWidth=".8"
              opacity=".42"
            />
          </g>
        ))}
        <path
          d={`M${innerX} ${floor + 0.7}h${innerWidth}`}
          stroke="#fffdf6"
          strokeWidth="1.4"
          opacity=".43"
        />
      </Hit>
      <g aria-hidden="true" pointerEvents="none">
        {inletPumps.map((x) => (
          <g key={x}>
            <image
              href="/assets/intake-vt-column.webp"
              x={x - 5}
              y={basin.y + 4}
              width="10"
              height="34"
              preserveAspectRatio="none"
            />
            <image
              href="/assets/intake-vt-strainer.webp"
              x={x - 5.5}
              y={basin.y + 37}
              width="11"
              height="8"
              preserveAspectRatio="none"
            />
          </g>
        ))}
        <path
          d={`M58 ${basin.y + 1}h300v4H58Z`}
          fill={paint("aluminium")}
          stroke="#727b7c"
          strokeWidth=".65"
        />
        <path d={`M59 ${basin.y + 1}h298`} stroke="#faf7ed" strokeWidth="1.2" />
        <Pipe d={`M57 ${basin.y + 6}H359`} size={5} />
        <path
          d={`M61 ${basin.y + 5}v5m294-5v5`}
          stroke={paint("steel")}
          strokeWidth="2.8"
        />
      </g>
      <g transform={waterPlane}>
        {waterHeight > 0 && (
          <svg
            y={waterline}
            width={innerWidth}
            height={waterHeight}
            overflow="hidden"
            className={displayedLevel !== null ? "wtp-water-window" : undefined}
            pointerEvents="none"
            aria-hidden="true"
            opacity={displayedLevel === null ? 0.48 : 1}
          >
            <rect
              width={innerWidth}
              height="60"
              fill={`url(#${finishId}-depth)`}
            />
            {inletPumps.map((x) => (
              <rect
                key={x}
                x={x - innerX - 3}
                y={3 / openingScale - waterline}
                className={displayedLevel !== null ? "wtp-water-window" : undefined}
                width="6"
                height={26 / openingScale}
                rx="1.3"
                fill={`url(#${finishId}-submerged-leg)`}
              />
            ))}
          </svg>
        )}
        {agitated && waterHeight > 0 && (
          <svg
            y={waterline}
            width={innerWidth}
            height={waterHeight}
            overflow="hidden"
            className="wtp-water-window"
            data-wtp-agitation="inlet-basin"
            pointerEvents="none"
            aria-label="Illustrated basin turbulence from the common inlet flow"
          >
            <g className="wtp-glints" fill="none" strokeLinecap="round">
              <path
                d="M6 18q12 0 22-2m4 18q12-4 20-2m-4 6q7-3 13-2m18-7q7-3 20 0m-9 6q10-2 18-1m-1-13q8-2 23-2m-2 14q13-3 24-2m14 6q5-3 19-4m-1-7q9-3 23-2m-10 9q10-3 24-1m1 5q9-1 15-4m8-11q8-2 18 1m-4 8q8-2 20-1"
                stroke="#31accc"
                strokeWidth="1.25"
              />
              <g transform={`translate(0 ${waterHeight - 20})`}>
                <path
                  d="M11 10q4-1 8-1m1 6q5-2 11-2m8-7 6-2m4 13q6-2 12-1m8-5q5-2 13-2m2 7 4-1m8-9q6 1 11 0m2 11q8-3 16-2m5-5 6 1m2-3q3-1 10-1m10 10q7-2 15-1m-2-8 6-2m10 7q7-3 14-3m2 6 6-2m8 2q8-3 15-3m4-5 6-1m4 9q7-2 14-2m4-5q4-1 9-1"
                  stroke="#1eabd2"
                  strokeWidth="1.8"
                />
                <path
                  d="M10 16q7-3 15-3m26 4 7-1m16-4 9-2m20 5 8-1m16 3 7-3m21 3 9-2m23-3 9-2m26 4 6-1m17 3 6-2"
                  stroke="#7cd5ed"
                  strokeWidth=".9"
                />
              </g>
            </g>
            {inletFoamCrests.map(
              ({ x, y, width, plume, flecks, glints }, index) => (
                <g
                  key={x}
                  transform={`translate(${x} ${y / openingScale}) scale(1 ${1 / openingScale})`}
                >
                  <ellipse rx={width} ry="9" fill={`url(#${finishId}-foam)`} />
                  <g fill="none" strokeLinecap="round">
                    <path
                      d={flecks}
                      stroke="#8ce7fc"
                      strokeWidth="1.05"
                      opacity=".61"
                    />
                    <path
                      d={glints}
                      stroke="#cefaff"
                      strokeWidth="1.22"
                      opacity=".89"
                    />
                    <path
                      className="wtp-spray"
                      d={plume}
                      stroke="#e7fdff"
                      strokeWidth="1.15"
                      strokeDasharray="4 2 1 5"
                      style={{ animationDelay: `${index * -0.2}s` }}
                    />
                  </g>
                </g>
              ),
            )}
          </svg>
        )}
      </g>
    </g>
  );
}

const aerationFoamFlecks = Array.from({ length: 126 }, (_, index) => {
  const x = 164 + ((index * 43) % 112) + (index % 3) * 0.15;
  const y = 267 + ((index * 131) % 23) + (index % 7) * 0.12;
  const width = 0.35 + ((index * 17) % 9) * 0.17;
  const rise = ((index % 5) - 2) * 0.28;
  return `M${x.toFixed(2)} ${y.toFixed(2)}q${(width / 2).toFixed(2)} ${rise.toFixed(2)} ${width.toFixed(2)} 0`;
}).join("");

const aerationFallingFlecks = Array.from({ length: 82 }, (_, index) => {
  const y = ((index * 139) % 539) / 10;
  const offset = (((index * 89) % 281) - 140) / 10;
  const x = 17 + offset * (1 - y / 94);
  const drop = 0.3 + ((index * 13) % 25) / 10;
  const drift = (((index * 17) % 27) - 13) / 13;
  return `M${x.toFixed(1)} ${y.toFixed(1)}l${drift.toFixed(1)} ${drop.toFixed(1)}`;
}).join("");

function InletMotor({ x, id }: { x: number; id: string }) {
  const status = useDrive(id);
  const running = status === "RUN";
  const badge = running ? "#087841" : status === "TRIP" ? "#a33e06" :
    status === "OFF" ? "#b91c2c" : "#34465c";
  return (
    <Hit id={id}>
      <g transform={`translate(${x} 0)`} data-wtp-drive={id} data-running={running}>
        <rect x="-8" y="98" width="16" height="22" rx="2" fill="#053d68" />
        <image href="/assets/intake-ref-motor.webp" x="-8.4" y="75" width="19.4" height="24" />
        <rect x="-3" y="94" width="6" height="8" fill="#b8d8e7" />
        <path
          className={running ? "wtp-coupling" : undefined}
          d="M-2 94v8M1 94v8"
          stroke="#234766"
          strokeDasharray="2 3"
          strokeWidth="1.6"
        />
        <image href="/assets/intake-vt-guard.webp" x="-10.5" y="93.5" width="19" height="10" />
        <image href="/assets/intake-vt-discharge.webp" x="-9.5" y="101.5" width="19" height="7.6" />
        {running && <>
          <WaterRoute d="M0 153V122M0 108V104H-11" size={4} moving/>
          <ImpellerWindow x={0} y={148} r={6.7}/>
        </>}
        <rect x="-19" y="109" width="38" height="11" rx="3" fill={badge} stroke="#fff" strokeWidth=".6" />
        <text y="117" textAnchor="middle" fontSize="7" fontWeight="800" fill="white">
          {status}
        </text>
      </g>
    </Hit>
  );
}

// Scope the shared Intake readings to the pump bank. The fountain has its own WTP meter.
function IntakeBank({children}: React.PropsWithChildren) {
  const ctx = useContext(SceneData);
  const navigate = useNavigate();
  const intake = useLiveTelemetryStore(s => s.wsConnected ? s.intake : null);
  const plant = ctx.state;
  if (plant?.isDemo || (plant && plant.signals.inlet_p01_run.status !== "UNMAPPED")) return <>{children}</>;
  const state = plant && intake && !intake.isDemo ? {
    ...plant, signals: {
      ...plant.signals,
      inlet_flow_m3h: intake.signals.flow_m3h,
      inlet_totalizer_m3: intake.signals.totalizer_m3,
      inlet_pressure_bar: intake.signals.header_pressure_bar,
    },
  } : null;
  if (state && intake) for (const n of ["01","02","03","04"] as const) {
    state.signals[`inlet_p${n}_run`] = intake.signals[`p${n}_run`];
    state.signals[`inlet_p${n}_pressure_bar`] = intake.signals[`pt${n}_bar`];
  }
  return <SceneData.Provider value={{...ctx,state,select:ctx.select ? () => navigate("/intake") : undefined}}><g data-intake-bank="true">{children}</g></SceneData.Provider>;
}

function Inlet({ fountainOnly = false }: { fountainOnly?: boolean }) {
  const aeration = useReading("inlet_flow_m3h").number;
  const level = useLevelPercent("aeration_level_pct");
  const basinClip = useId().replace(/[^a-z0-9]/gi, "") + "basin";
  const sheetFinish = basinClip + "-sheet";
  const splashLight = basinClip + "-splash-light";
  const foamField = basinClip + "-foam-field";
  const foamFade = basinClip + "-foam-fade";
  const fallingSheet = basinClip + "-falling-sheet";
  const fallingSpray = basinClip + "-falling-spray";
  const chuteShade = basinClip + "-chute-shade";
  const waterline =
    level === null
      ? null
      : 342 - (85 * Math.min(100, Math.max(0, level))) / 100;
  return (
    <g>
      <IntakeBank>
      <Pipe
        d={
          fountainOnly
            ? "M35 362H203Q222 362 222 343V287"
            : "M332 45H44Q27 45 27 62V340Q27 362 46 362H203Q222 362 222 343V287"
        }
        id="inlet_flow_m3h"
        size={15}
      />
      {!fountainOnly && (
        <>
          <ReservoirUnion x={334} y={45} horizontal scale={1.33}/>
          <ReservoirUnion x={27} y={323} scale={1.28}/>
          <ReservoirUnion x={65} y={362} horizontal scale={1.28}/>
          <InletBasin />
          <text x="143" y="198" textAnchor="middle" className="wtp-engraved">INTAKE WELL</text>
          <PipeFitting x={50} y={45} handwheel />
          <g aria-hidden="true" pointerEvents="none" fill="none">
            <path d="M18 60q9 2 18 0" stroke="#4a535a" strokeWidth="3.1" />
            <path
              d="M18.5 59q8.5 1.4 17 0"
              stroke="#e7ebeb"
              strokeWidth="1.6"
            />
          </g>
          <Readout id="inlet_pressure_bar" w={57} x={97} y={19} unit="bar" />
          <text x="162" y="23" textAnchor="end" className="wtp-engraved">
            Flow
          </text>
          <Readout id="inlet_flow_m3h" x={214} y={19} w={91} unit="m³/h" />
          <text x="330" y="23" textAnchor="end" className="wtp-engraved">
            Totalized
          </text>
          <Readout id="inlet_totalizer_m3" x={378} y={19} w={82} unit="m³" />
          {inletPumps.map((x, i) => {
            const takeoffX = x - 27;
            return (
              <g key={x} data-wtp-fitting="inlet-pump">
                <Pipe d={`M${takeoffX} 45V95Q${takeoffX} 104 ${takeoffX+9} 104H${x}V125`} size={6}/>
                <Joint x={takeoffX} y={45} size={8}/>
                <ReservoirUnion x={takeoffX} y={55} scale={.66}/>
                <ReservoirUnion x={takeoffX} y={92} scale={.59}/>
                <ReservoirUnion x={x-13} y={104} horizontal scale={.58}/>
                <PumpRoute id={"inlet_p"+slot(i+1)+"_run"} size={4}
                  d={`M${x} 125V104H${takeoffX+9}Q${takeoffX} 104 ${takeoffX} 95V45`}/>
                <InletMotor
                  x={x}
                  id={"inlet_p" + slot(i + 1) + "_run"}
                />
                <Readout
                  x={x + 3}
                  y={64}
                  w={46}
                  unit="bar"
                  id={"inlet_p" + slot(i + 1) + "_pressure_bar"}
                />
              </g>
            );
          })}
        </>
      )}
      </IntakeBank>
      <defs>
        <clipPath id={basinClip}>
          <path d="M161 257h119v39h-34v46h-47v-46h-38Z" />
        </clipPath>
        <linearGradient id={sheetFinish} x2="0%" y2="100%">
          <stop stopColor="#70f5ff" />
          <stop offset=".24" stopColor="#09bfe9" />
          <stop offset=".7" stopColor="#009bc8" />
          <stop offset="1" stopColor="#0088b2" />
        </linearGradient>
        <radialGradient id={splashLight}>
          <stop stopColor="#c3fbff" stopOpacity=".7" />
          <stop offset=".34" stopColor="#85f1ff" stopOpacity=".48" />
          <stop offset="1" stopColor="#4cdef5" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={foamField}>
          <stop stopColor="white" />
          <stop offset=".45" stopColor="white" stopOpacity=".87" />
          <stop offset="1" stopColor="white" stopOpacity=".18" />
        </radialGradient>
        <mask
          id={foamFade}
          maskUnits="userSpaceOnUse"
          x="161"
          y="264"
          width="119"
          height="35"
        >
          <rect
            x="161"
            y="264"
            width="119"
            height="35"
            fill={`url(#${foamField})`}
          />
        </mask>
        <clipPath id={fallingSheet}>
          <path d="M0 0h36l-1 13q-1 12 0 25l1 18H0l1-14 1-15Q2 16 0 0Z" />
        </clipPath>
        <linearGradient id={chuteShade} x2="0%" y2="100%">
          <stop stopColor="#007fb8" stopOpacity=".03" />
          <stop offset=".32" stopColor="#007fb8" stopOpacity=".11" />
          <stop offset=".83" stopColor="#0076a6" stopOpacity=".4" />
          <stop offset="1" stopColor="#05759d" stopOpacity=".28" />
        </linearGradient>
        <g id={fallingSpray} fill="none" strokeLinecap="round">
          <g clipPath={`url(#${fallingSheet})`}>
            <rect width="36" height="56" fill={`url(#${sheetFinish})`} />
            <image
              href="/assets/wtp-cascade.webp"
              x="-3"
              width="42"
              height="56"
              preserveAspectRatio="none"
              opacity=".93"
            />
            <rect width="36" height="56" fill={`url(#${chuteShade})`} />
            <path
              d="M1 1q6 1 9 5m-2-2c2 3 6 4 6 8s4 6 4 9m-3-18c-1 6 3 8 2 12s2 5 1 9c-1 5 3 7 2 11s-2 4-1 7m14-39c-8 2-6 5-10 6s-4 3-6 6m14 15q-5 1-7 5l-4 1m-9-6q2 6 8 8m1 5q3 4-2 7m1 0 1 5"
              stroke="#e0fdff"
              strokeWidth="1"
              opacity=".66"
            />
            <path
              d={aerationFallingFlecks}
              stroke="#cefcff"
              strokeWidth=".62"
              opacity=".63"
            />
            <path
              className="wtp-spray"
              d="M4 2q7 4 9 11t5 14q1 5 2 10l-2 18M14 0q1 8 3 11l2 7q-2 8 1 14t-1 9q2 7 0 12M29 0q-4 7-9 12t-2 10M24 27q1 5-3 9l-2 6"
              stroke="#f2ffff"
              strokeWidth="1.18"
              strokeDasharray=".5 1.1 1.6 2.1 .4 3"
              opacity=".86"
              style={{ animationDuration: "0.46s" }}
            />
            <path
              className="wtp-spray"
              d="M3 4q4 4 5 10m2 3q3 6 4 12m15-25q-4 6-5 11m5 1-4 8m7 2-3 8-6 6m-12-9q0 5 5 8m10 5q-2 5-6 7"
              stroke="#c6f7ff"
              strokeWidth=".88"
              strokeDasharray=".6 1.7 1 3.1 .45 3.7"
              opacity=".72"
              style={{ animationDuration: "0.71s", animationDelay: "-.22s" }}
            />
          </g>
          <path
            className="wtp-spray"
            d="M1 4q3 5 6 19m30-17q-5 5-6 16M7 24q4 8 3 18m20-12 1 7M2 30l2 5m30-12-2 9m-23 13-3 8m27-14 1 11"
            stroke="#bcf8ff"
            strokeWidth=".8"
            strokeDasharray=".6 2.5 1.2 3.4 .8 3.5"
            opacity=".78"
          />
        </g>
      </defs>
      <Hit id="aeration_level_pct" label="Aeration fountain level">
        <g clipPath={`url(#${basinClip})`}>
          <Water x={161} y={257} w={119} h={85} id="aeration_level_pct" />
        </g>
      </Hit>
      {aeration !== null && aeration > 0 && (
        <g pointerEvents="none" aria-hidden="true" data-wtp-cascade="flowing">
          <g clipPath={`url(#${basinClip})`}>
            <path
              d="M163 260q28 1 51 0t65 0v9H163Z"
              fill="#cce1e9"
              opacity=".7"
            />
            <path
              d="M163 266q28 1 51-1t65 0v25h-37q-7 0-9 5h-23q-2-5-9-5h-38Z"
              fill={`url(#${sheetFinish})`}
            />
            <image
              href="/assets/wtp-weir.webp"
              x="162"
              y="264"
              width="118"
              height="30"
              preserveAspectRatio="none"
              opacity=".98"
            />
            <ellipse
              cx="221"
              cy="284"
              rx="42"
              ry="15"
              fill={`url(#${splashLight})`}
              opacity=".36"
            />
            <path
              d="M165 267q19-1 38 0m36 0q18-2 38-1M165 289h34m46 0h32"
              fill="none"
              stroke="#a3f3fa"
              strokeWidth="1.5"
              strokeOpacity=".7"
            />
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path
                d={aerationFoamFlecks}
                mask={`url(#${foamFade})`}
                stroke="#dbfdff"
                strokeWidth=".72"
                opacity=".81"
              />
            </g>
            <path
              className="wtp-spray"
              d="M174 271q14-1 25 7l16 5m-37-4q14 5 22 7l13 2m-17-22q13 2 24 17m-28-6 10 5 10 2 9 5m44-20q-13 0-24 8l-16 8m47-6q-16 2-22 5l-15 1m22-20q-13 4-23 11l-7 12m34-12-12 0-7 4-7 1-6 9"
              fill="none"
              stroke="#f1ffff"
              strokeWidth=".8"
              strokeDasharray=".6 1.45 1.25 2 .65 3.25 1 1.8"
              strokeLinecap="round"
              opacity=".56"
            />
          </g>
          {waterline !== null && waterline > 286 && waterline < 338 && <SurfaceWake x={222} y={waterline} scale={.62}/>}
          {waterline !== null && waterline > 286 && (
            <svg
              x="201"
              y="286"
              width="42"
              height={waterline - 286}
              overflow="hidden"
            >
              <use href={`#${fallingSpray}`} transform="scale(1.17 1)" />
            </svg>
          )}
          {waterline !== null && level !== 0 && (
            <g clipPath={`url(#${basinClip})`}>
              <svg
                x="201"
                y={waterline}
                width="42"
                height={342 - waterline}
                overflow="hidden"
              >
                <use
                  href={`#${fallingSpray}`}
                  y={286 - waterline}
                  transform="scale(1.17 1)"
                  opacity=".84"
                />
                <path
                  className="wtp-spray"
                  d="M16 1q4 6 3 11t1 12m4-22q-3 7-3 17"
                  fill="none"
                  stroke="#c6fbff"
                  strokeWidth="1"
                  strokeDasharray=".7 2.4 1.2 5"
                  opacity=".62"
                />
              </svg>
              <path
                transform={`translate(222 ${waterline})`}
                d="M-11 1l3-.7 3 .8m2-.5 5 .4 3-.6m3 .3 3 .5m-20 2 3-1 4 1m3 0 3-.5 2 .5m-11 2 2-.4 2 .4"
                fill="none"
                stroke="#d8fbff"
                strokeLinecap="round"
                strokeWidth=".85"
                opacity=".69"
              />
            </g>
          )}
        </g>
      )}
      <image
        x="150"
        y="251"
        width="141"
        height="109"
        href="/assets/wtp-weir-frame.webp"
        pointerEvents="none"
      />
      <g fill="none" pointerEvents="none" aria-hidden="true">
        <path
          d="M168 262h38m31 0h35M157 287h42m47 0h34"
          stroke="#eff7f6"
          strokeWidth="2.15"
          strokeLinecap="round"
          opacity=".82"
        />
        <path
          d="M158 290h39m51 0h31m-79 47h10m22 0h13"
          stroke="#9b9e97"
          strokeWidth="1.15"
          opacity=".72"
        />
      </g>
      <ReservoirUnion x={222} y={349} scale={1.32}/>
      <Strip x={160} y={240} w={137} text="AERATION FOUNTAIN" />
      <rect
        x="60"
        y="295"
        width="88"
        height="53"
        rx="6"
        fill="#9caebb"
        opacity=".45"
        pointerEvents="none"
      />
      <rect
        x="59"
        y="293"
        width="88"
        height="53"
        rx="6"
        fill="#f3f7fb"
        stroke="#c4d4e2"
        pointerEvents="none"
      />
      <Readout id="aeration_ph" x={103} y={308} w={78} unit="pH" />
      <Readout id="aeration_turbidity_ntu" x={103} y={333} w={78} unit="NTU" />
      <g>
        <rect
          x="239"
          y="182"
          width="179"
          height="53"
          rx="7"
          fill="#9caebb"
          opacity=".36"
          pointerEvents="none"
        />
        <rect
          x="238"
          y="180"
          width="179"
          height="53"
          rx="7"
          fill="#f3f7fb"
          stroke="#c4d4e2"
          pointerEvents="none"
        />
        <text x="248" y="197" className="wtp-engraved">
          Flow
        </text>
        <text x="248" y="220" className="wtp-engraved">
          Totalized
        </text>
        <Readout id="inlet_flow_m3h" x={361} y={193} w={99} unit="m³/h" />
        <Readout id="inlet_totalizer_m3" x={361} y={215} w={99} unit="m³" />
      </g>
    </g>
  );
}
function Mixer({detail=false}:{detail?:boolean}) {
  const status=useDrive("flash_mixer_run");
  const running = status === "RUN";
  const { number: level, r: flashSignal } = useReading("flash_level_pct");
  const displayedLevel = useLevelPercent("flash_level_pct");
  const turbulenceId = useId().replace(/[^a-z0-9]/gi, "") + "mixer";
  const bladeFinish = `${turbulenceId}-blade`;
  const shaftFinish = `${turbulenceId}-shaft`;
  const concreteFinish = `${turbulenceId}-concrete`;
  const apronClip = `${turbulenceId}-apron`;
  const curbClip = `${turbulenceId}-curbs`;
  const dryWallFinish = `${turbulenceId}-dry-wall`;
  const basinFinish = `${turbulenceId}-basin`;
  const microbubbles = useMemo(() => {
    const shadow: string[] = [];
    const bright: string[] = [];
    for (let row = 0; row < 17; row++) {
      for (let column = 0; column < 23; column++) {
        const index = row * 23 + column + 1;
        const spread = Math.imul(index ^ (index >>> 8), 0x9e3779b1);
        const seed = Math.imul(spread ^ (spread >>> 16), 0x7feb352d) >>> 0;
        const x = (column + (seed & 255) / 256) * 1.63;
        const y = (row + ((seed >>> 8) & 255) / 256) * 1.47;
        const length = 0.18 + ((seed >>> 16) & 31) / 54;
        const path = `M${x.toFixed(2)} ${y.toFixed(2)}h${length.toFixed(2)}`;
        ((seed >>> 22) & 1 ? bright : shadow).push(path);
      }
    }
    return { shadow: shadow.join(""), bright: bright.join("") };
  }, []);
  const basinTop = 255;
  const basinBottom = 325;
  const basinDepth = basinBottom - basinTop;
  const waterHeight = (basinDepth * (displayedLevel ?? 0)) / 100;
  const waterline = basinBottom - waterHeight;
  const upperCrests =
    "M607 280l4 1 5-2 3 1m-3 2 5 1 4-3 3 2m-4 2 5-1 3 2 4-1m-9 3 6-1 3 3m-5 2 4-2 4 2 3-1m-6 5 5-2 4 2m-4 3 5-1 4 4m20-13 3-4 4-1 2-3m-6 9 4-2 3-4 4-1m-6 9 5-3 2-3m-11 11 4-2 3-4m10-7 5-2 5 1m-4 2 6-1m-77 1 3-.5m12-2 2 1m24 7 2-.6m13-10 2-2m13 1 4-1m-74 13 5-1";
  const paint = useMaterial();
  return (
    <g>
      <defs>
        <linearGradient id={bladeFinish} x2="0%" y2="100%">
          <stop stopColor="#daeef0" />
          <stop offset=".27" stopColor="#fff" />
          <stop offset=".56" stopColor="#a7b9bc" />
          <stop offset=".8" stopColor="#647e85" />
          <stop offset="1" stopColor="#2d525f" />
        </linearGradient>
        <linearGradient id={shaftFinish}>
          <stop stopColor="#4e656e" />
          <stop offset=".22" stopColor="#a6bac0" />
          <stop offset=".39" stopColor="#f4f9f6" />
          <stop offset=".59" stopColor="#deebed" />
          <stop offset=".81" stopColor="#859ba2" />
          <stop offset="1" stopColor="#40555e" />
        </linearGradient>
        <linearGradient id={concreteFinish} x2="0%" y2="100%">
          <stop stopColor="#d6d0c8" />
          <stop offset=".21" stopColor="#b8b8b5" />
          <stop offset=".56" stopColor="#a7a7a4" />
          <stop offset=".93" stopColor="#a5a49e" />
          <stop offset="1" stopColor="#777976" />
        </linearGradient>
        <clipPath id={apronClip}>
          <path d="M571 325h171v22H571Z" />
        </clipPath>
        <clipPath id={curbClip}>
          <path d="M571 249h12v27h-12Zm159 0h12v27h-12ZM571 295h10v31h-10Zm161 0h10v31h-10Z" />
        </clipPath>
        <linearGradient
          id={dryWallFinish}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="255"
          x2="0"
          y2="325"
        >
          <stop stopColor="#f2efe4" />
          <stop offset=".13" stopColor="#d5dbe0" />
          <stop offset=".29" stopColor="#a2afb4" />
          <stop offset="1" stopColor="#697984" />
        </linearGradient>
        <linearGradient
          id={basinFinish}
          gradientUnits="userSpaceOnUse"
          x1="582"
          y1="255"
          x2="582"
          y2="332"
        >
          <stop stopColor="#056786" stopOpacity=".78" />
          <stop offset=".26" stopColor="#007493" stopOpacity=".92" />
          <stop offset=".29" stopColor="#0b86a3" stopOpacity=".84" />
          <stop offset=".37" stopColor="#009ac0" stopOpacity=".07" />
          <stop offset=".62" stopColor="#058fb4" stopOpacity="0" />
          <stop offset=".83" stopColor="#079bc8" stopOpacity=".31" />
          <stop offset="1" stopColor="#067fab" stopOpacity=".38" />
        </linearGradient>
      </defs>
      <g pointerEvents="none">
        <rect x="278" y="276" width="665" height="8" fill={paint("masonry")} />
        <rect x="251" y="296" width="711" height="11" fill={paint("sill")} />
      </g>
      <Pipe d="M274 291H574" id="inlet_flow_m3h" size={14} tone="aqua" />
      <ReservoirUnion x={280} y={291} horizontal scale={1.28}/>
      <Pipe d="M733 291H940" size={14} tone="aqua" />
      <g
        aria-hidden="true"
        pointerEvents="none"
        fill="none"
        strokeLinecap="round"
      >
        <path
          d="M283 286.8H570m170 0h198"
          stroke="#077396"
          strokeWidth="1.2"
          opacity=".52"
        />
        <path
          d="M283 293.8H570m169 0h199"
          stroke="#12d3ef"
          strokeWidth="4.6"
          opacity=".79"
        />
        <path
          d="M283 292.6H571m168 0h199"
          stroke="#b9f9ff"
          strokeWidth="1.55"
          opacity=".86"
        />
        <path
          d="M283 295.9H571m168 .15h201"
          stroke="#057fa5"
          strokeWidth="1.1"
          opacity=".74"
        />
      </g>
      <g transform="translate(446 268)" aria-hidden="true" pointerEvents="none">
        <path
          d="M-6 5h12v11l3 3H-9l3-3Z"
          fill={paint("steel")}
          stroke="#496573"
          strokeWidth=".65"
        />
        <path d="M-6.8 15h13.6v6h-13.6Z" fill="#079cbe" />
        <path d="M-4 16v4m8 0v-4" stroke="#92ecf7" strokeWidth="1.1" />
        <path d="M-4.2-9h8.4v4h-8.4Z" fill="#33424a" />
        <rect
          x="-8"
          y="-6"
          width="16"
          height="12"
          rx="2"
          fill={paint("gold")}
          stroke="#74512a"
          strokeWidth=".75"
        />
        <path
          d="M-7.3-4.6h14.6M-7.3 2.8h14.6m-13.8-7v9m13-9v9"
          fill="none"
          stroke="#fff2a2"
          strokeWidth=".72"
          opacity=".83"
        />
      </g>
      <Hit id="flash_level_pct" label="FLASH MIXER">
        <rect
          x="575"
          y="330"
          width="168"
          height="24"
          rx="6"
          fill="#263746"
          opacity=".31"
          filter={paint("cast-shadow")}
        />
        <path
          d="M574 252h164v95H574Z"
          fill="#a7a49a"
          stroke="#858e90"
          strokeWidth=".8"
        />
        <Water
          x={582}
          y={basinTop}
          w={149}
          h={basinDepth}
          id="flash_level_pct"
        />
        {displayedLevel !== null && waterline > basinTop && (
          <rect
            x="583"
            y={basinTop}
            width="147"
            height={waterline - basinTop}
            className={level === null ? undefined : "wtp-water-window"}
            fill={`url(#${dryWallFinish})`}
            pointerEvents="none"
          />
        )}
        {waterHeight > 0 && (
          <rect
            x="582"
            y={waterline}
            width="149"
            height={waterHeight}
            className={level === null ? undefined : "wtp-water-window"}
            fill={`url(#${basinFinish})`}
            opacity={level === null ? 0.63 : 1}
            pointerEvents="none"
          />
        )}
        <path
          d="M574 325h164v22H574Z"
          fill={`url(#${concreteFinish})`}
          stroke="#85837d"
          strokeWidth=".7"
        />
        <path
          d="M575 325.3h162m-161 3.5h160"
          fill="none"
          stroke="#f1e6d9"
          strokeWidth="1.25"
          opacity=".52"
        />
        <path
          d="M577 331h159m-158 15h158"
          fill="none"
          stroke="#666766"
          strokeWidth=".75"
          opacity=".46"
        />
        <path d="M574.5 346.7h163v1h-163Z" fill="#656867" />
        <image
          href="/assets/wtp-mixer-housing.webp"
          x="571"
          y="249"
          width="171"
          height="98"
          clipPath={`url(#${apronClip})`}
          pointerEvents="none"
          aria-hidden="true"
        />
        <text
          x="656.5"
          y="340.4"
          fill="#122650"
          textAnchor="middle"
          fontSize="12.6"
          fontWeight="800"
          letterSpacing=".1"
          textLength="84"
          lengthAdjust="spacingAndGlyphs"
          stroke="#e6e6dc"
          strokeWidth=".6"
          paintOrder="stroke"
        >
          FLASH MIXER
        </text>
      </Hit>
      <g pointerEvents="none" aria-hidden="true">
        <path
          d="M575 253h8v74h-8Zm155 0h8v74h-8Z"
          fill={`url(#${concreteFinish})`}
          stroke="#8a9292"
          strokeWidth=".65"
        />
        <path
          d="M576 326v-72h6m148 0h7v72"
          fill="none"
          stroke="#fbf5e4"
          strokeWidth="1.3"
        />
        <path
          d="M581 258v66m151-66v66"
          fill="none"
          stroke="#42575c"
          strokeWidth="1"
          opacity=".65"
        />
        <path
          d="M583 253h147v2H583Z"
          fill="#c5c2bc"
          stroke="#8c9698"
          strokeWidth=".65"
          pointerEvents="none"
        />
        <image
          href="/assets/wtp-mixer-housing.webp"
          x="571"
          y="249"
          width="171"
          height="98"
          clipPath={`url(#${curbClip})`}
        />
        <Pipe
          d="M598 248Q603 254 603 261V276M718 248Q712 254 712 261V276"
          size={9}
        />
        {[603, 712].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path
              d="M-10 258h17v6h-17Z"
              fill={paint("steel")}
              stroke="#697371"
              strokeWidth=".65"
            />
            <rect
              x="-6"
              y="265"
              width="12"
              height="3.5"
              rx="1"
              fill={paint("aluminium")}
              stroke="#7e8d8a"
              strokeWidth=".5"
            />
            <path
              d="M-3 270v7m5-7v7"
              stroke="#bbd2d5"
              strokeWidth=".8"
              opacity=".69"
            />
            <ellipse
              cy="277"
              rx="4"
              ry="1.1"
              fill="#34535b"
              stroke="#c0d3d1"
              strokeWidth=".45"
            />
          </g>
        ))}
        <Pipe d="M658 219v6" size={7} />
      </g>
      {running && (level !== null || flashSignal?.status === "UNMAPPED") && waterline < 303 && (
        <g
          data-wtp-agitation="flash-mixer"
          pointerEvents="none"
          aria-hidden="true"
        >
          <defs>
            <clipPath id={turbulenceId + "-clip"}>
              <rect x="584" y={waterline} width="144" height={waterHeight} />
            </clipPath>
            <radialGradient id={turbulenceId + "-wash"}>
              <stop stopColor="#91e8fa" stopOpacity=".58" />
              <stop offset=".51" stopColor="#32d7f7" stopOpacity=".36" />
              <stop offset="1" stopColor="#22b8e2" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={turbulenceId + "-foam-density"}>
              <stop stopColor="white" />
              <stop offset=".57" stopColor="white" stopOpacity=".83" />
              <stop offset="1" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={turbulenceId + "-plume"}>
              <stop stopColor="#baf6ff" stopOpacity=".55" />
              <stop offset=".43" stopColor="#83efff" stopOpacity=".42" />
              <stop offset="1" stopColor="#30d3f4" stopOpacity="0" />
            </radialGradient>
            <linearGradient
              id={turbulenceId + "-submerged-collars"}
              gradientUnits="userSpaceOnUse"
              x1="584"
              y1="265"
              x2="584"
              y2="282"
            >
              <stop stopColor="#007594" stopOpacity=".7" />
              <stop offset=".56" stopColor="#007394" stopOpacity=".68" />
              <stop offset=".8" stopColor="#018eae" stopOpacity=".14" />
              <stop offset="1" stopColor="#009cbc" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={turbulenceId + "-collar-fade"}>
              <stop stopColor="white" />
              <stop offset=".14" stopColor="white" />
              <stop offset=".25" stopColor="white" stopOpacity="0" />
              <stop offset=".75" stopColor="white" stopOpacity="0" />
              <stop offset=".87" stopColor="white" />
              <stop offset="1" stopColor="white" />
            </linearGradient>
            <mask
              id={turbulenceId + "-collar-mask"}
              x="584"
              y="255"
              width="144"
              height="27"
              maskUnits="userSpaceOnUse"
            >
              <rect
                x="584"
                y="255"
                width="144"
                height="27"
                fill={`url(#${turbulenceId}-collar-fade)`}
              />
            </mask>
            <linearGradient
              id={turbulenceId + "-aerated-depth"}
              x2="0%"
              y2="100%"
            >
              <stop stopColor="white" stopOpacity="0" />
              <stop offset=".27" stopColor="white" stopOpacity=".05" />
              <stop offset=".42" stopColor="white" stopOpacity=".64" />
              <stop offset=".67" stopColor="white" stopOpacity=".83" />
              <stop offset="1" stopColor="white" stopOpacity=".47" />
            </linearGradient>
            <mask
              id={turbulenceId + "-aerated-volume"}
              maskUnits="userSpaceOnUse"
              x="584"
              y="260"
              width="144"
              height="65"
            >
              <rect
                x="584"
                y="260"
                width="144"
                height="65"
                fill={`url(#${turbulenceId}-aerated-depth)`}
              />
            </mask>
            <pattern
              id={turbulenceId + "-microbubbles"}
              width="37.49"
              height="24.99"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-13)"
            >
              <g fill="none" strokeLinecap="round">
                <path
                  d={microbubbles.shadow}
                  stroke="#07597d"
                  strokeWidth=".72"
                />
                <path
                  d={microbubbles.bright}
                  stroke="#f1fcff"
                  strokeWidth=".84"
                />
              </g>
            </pattern>
            <mask
              id={turbulenceId + "-foam-mask"}
              maskUnits="userSpaceOnUse"
              x="575"
              y="260"
              width="166"
              height="74"
            >
              <ellipse
                cx="655"
                cy="297"
                rx="57"
                ry="24"
                transform="rotate(-9 655 297)"
                fill={`url(#${turbulenceId}-foam-density)`}
              />
            </mask>
            <pattern
              id={turbulenceId + "-bubbles"}
              width="14"
              height="11"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(17)"
            >
              <path
                d="M1 1l.6.3m2 3 1-.3m1.1-2.5.6-.5m3 .4.45.35m1.7 2.4.7-.3M2 8l.25.4m2 2 .6-.4m1.2-3.5.9.2m2 4 1-.6m1.1-2.8.7.3m1-1.8.4-.2"
                stroke="#75e9ff"
                strokeWidth=".9"
                strokeLinecap="round"
              />
              <path
                d="M1 5.5l.45.3m4-2.1.65-.3m1.7 2.3.45.4m3.1 2.1.4-.3m-4.9 1.6.5.25m5.3-8.1.4.3"
                stroke="#f4feff"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </pattern>
          </defs>
          <g clipPath={`url(#${turbulenceId}-clip)`}>
            <rect
              x="584"
              y="255"
              width="144"
              height="27"
              fill={`url(#${turbulenceId}-submerged-collars)`}
              mask={`url(#${turbulenceId}-collar-mask)`}
            />
            <ellipse
              cx="653"
              cy="295"
              rx="61"
              ry="23"
              fill={`url(#${turbulenceId}-wash)`}
            />
            <ellipse
              cx="653"
              cy="287"
              rx="34"
              ry="13"
              transform="rotate(-11 653 287)"
              fill={`url(#${turbulenceId}-plume)`}
            />
            <ellipse
              cx="629"
              cy="283"
              rx="25"
              ry="8.5"
              transform="rotate(16 629 283)"
              fill={`url(#${turbulenceId}-plume)`}
            />
            <ellipse
              cx="678"
              cy="283"
              rx="24"
              ry="8"
              transform="rotate(-22 678 283)"
              fill={`url(#${turbulenceId}-plume)`}
            />
            <rect
              x="584"
              y="260"
              width="144"
              height="65"
              fill={`url(#${turbulenceId}-microbubbles)`}
              mask={`url(#${turbulenceId}-aerated-volume)`}
            />
            <g mask={`url(#${turbulenceId}-foam-mask)`}>
              <rect
                x="578"
                y="262"
                width="160"
                height="73"
                fill={`url(#${turbulenceId}-bubbles)`}
                className="wtp-glints"
              />
            </g>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path
                d={upperCrests}
                stroke="#81eaff"
                strokeWidth="2.65"
                opacity=".54"
              />
              <path
                d={upperCrests}
                stroke="#edffff"
                strokeWidth=".86"
                strokeDasharray="1.7 .85 3.5 1.35"
                opacity=".84"
              />
              <path
                d="M621 293l6-2 3-4 5-1m-9 7 5-1 2-3m-9 10 6-3 6-1m-16 5 4-1m9-13 5-3m-9 20 8-3 4-4m-5-5 6-1 4-3m-7 11 6-2m-5 9 6-3m12-6 5-6 4 1 3-5m-7 5 5-6 6-2m-5 11 6-3 4-6m-7 11 8-3 4-4m-15 13 5-2m10-8 8-4m0 3 5-1m-35 17 8-2 6 2 8-2m-42-4-8 3-7-1m48 9 8-2"
                stroke="#9feeff"
                strokeWidth="2.5"
                opacity=".51"
              />
              <path
                d="M621 293l6-2 3-4 4-1m-9 7 6-1m-8 8 7-4 6-1m-16 6 4-2m9-13 5-3m-8 20 7-3 4-4m-6-5 6-1 4-3m-7 11 6-2m-5 9 6-3m12-6 5-6 4 1 3-5m-7 5 5-6 5-2m-4 11 6-3 4-6m-7 11 8-3 3-4m-14 13 4-2m11-8 7-4m1 3 3-1m-35 17 8-2 6 2 6-2m-40-4-8 3-6-1m47 9 7-2m-59-23 2-1m18-12 1-2m30-1 2-3m-6 6 2-1m24 16 2 1"
                stroke="#efffff"
                strokeWidth=".9"
                opacity=".86"
              />
              <path
                className="wtp-spray"
                d="M651 300c-11-4-16-11-23-16m33 17c7-8 13-12 17-22m-22 24c-16 1-22 6-33 11m40-13c11-5 16-12 27-13m-65 12q8-4 15-4m37 8q8-4 14-4m-82-22q14-2 32 19m48-19q-15 2-28 18"
                stroke="#e1fcff"
                strokeDasharray=".7 1.5 2.4 3"
                strokeWidth="1.2"
              />
            </g>
          </g>
        </g>
      )}
      <Hit id="flash_mixer_run" label="Flash mixer drive">
        {detail && <Strip x={705} y={242} w={61} text={status}/>}
        <g data-wtp-drive="flash_mixer_run" data-running={running}>
          <path
            d="M655.4 242h7.2v60.6q-3.6 1.4-7.2 0Z"
            fill={`url(#${shaftFinish})`}
            stroke="#536b72"
            strokeWidth=".6"
          />
          <path d="M655 255h8v5l-1.4 2.5h-5.2L655 260Z" fill={paint("steel")} />
          <path d="M655 259.5h8" stroke="#647981" strokeWidth=".65" />
          <image
            href="/assets/wtp-mixer-drive.webp"
            x="644"
            y="219"
            width="30"
            height="39"
          />
          <ellipse
            cx="659"
            cy="308"
            rx="23"
            ry="4.5"
            fill="#123641"
            opacity=".45"
          />
          {running && (level !== null || flashSignal?.status === "UNMAPPED") && waterline < 303 && (
            <g clipPath={`url(#${turbulenceId}-clip)`}>
              <g transform="translate(659 302) scale(1.21 .52)"><Circulation kind="flash"/></g>
            </g>
          )}
          <g transform="translate(659 303) scale(1 .45)">
            <g className={running ? "wtp-blower-motion" : ""}>
              {[18, 108, 198, 288].map((angle) => (
                <g key={angle} transform={`rotate(${angle})`}>
                  <path
                    d="M4-3 21-8l1 8-2 7L4 2Z"
                    fill={`url(#${bladeFinish})`}
                    stroke="#526d72"
                    strokeWidth="1"
                  />
                  <path
                    d="M6-2 21-7M7 1l13 5"
                    stroke="#f0fcfc"
                    strokeWidth="1.15"
                  />
                  <path
                    d="M7-1 20-3"
                    stroke="#2a464c"
                    strokeWidth="1"
                    opacity=".72"
                  />
                </g>
              ))}
              <circle
                r="6.5"
                fill={paint("aluminium")}
                stroke="#3f626f"
                strokeWidth="1"
              />
              <circle r="3.5" fill={paint("steel")} />
            </g>
          </g>
          <path
            d="M657 304v9h4v-9"
            fill={paint("steel")}
            stroke="#b8d0d1"
            strokeWidth=".5"
          />
          <rect x="629" y="211" width="49" height="101" fill="transparent" />
        </g>
      </Hit>
    </g>
  );
}
function DosingLabel({
  id,
  name,
  x,
  y,
  width = 82,
}: {
  id: WtpSignalId;
  name: string;
  x: number;
  y: number;
  width?: number;
}) {
  const status = useDrive(id);
  const color =
    status === "RUN" ? "#119958" : status === "TRIP" ? "#c12436" : "#697984";
  return (
    <Hit id={id} label={name + " · " + status}>
      <Strip x={x} y={y} text={name} w={width} />
      <circle
        cx={x - width / 2 + 4}
        cy={y + 4.5}
        r="1.8"
        fill={color}
        stroke="#fff"
        strokeWidth=".45"
        aria-hidden="true"
      />
    </Hit>
  );
}
function Chemical() {
  const paint = useMaterial();
  return (
    <g>
      <Pipe d="M313 299v131q0 12 12 12H511" size={7} tone="gold" />
      <Pipe
        d="M209 425H293Q305 425 305 413V292M211 416v-5q0-5 7-5h69q10 0 10-10V291"
        size={5}
        tone="gold"
      />
      <g aria-hidden="true" pointerEvents="none" fill="none">
        <path
          d="M311.8 302v123q0 15 15 15h180m-287-35h67q9 0 9-10V293"
          stroke="#fff1b3"
          strokeWidth="1.3"
          opacity=".85"
        />
        <path
          d="M299 302v93q0 12-11 13h-53m79 17v5q0 10 11 10h33m36 0h16m36 0h16"
          stroke="#c65d24"
          strokeWidth="1.2"
          opacity=".64"
        />
        <path
          d="M315 432q1 9 12 11h174"
          stroke="#805323"
          strokeWidth=".75"
          opacity=".72"
        />
        <path
          d="M293 307h8m-8 36h8m7 69h10m-10 8h10m180 17v10"
          stroke={paint("steel")}
          strokeWidth="2"
        />
      </g>
      <Convey medium="alum" id="alum01_pump_run" alternate="alum02_pump_run" size={3} d="M211 416v-5q0-5 7-5h69q10 0 10-10V291"/>
      <Convey medium="lime" id="lime01_pump_run" alternate="lime02_pump_run" size={3} d="M209 425H293Q305 425 305 413V292"/>
      <Convey medium="chlorine" direct id="prechlorine_run" d="M511 442H325q-12 0-12-12V299"/>
      <DosingLabel
        id="alum_run"
        x={260}
        y={387}
        name="ALUM DOSING"
        width={77}
      />
      <DosingLabel
        id="lime_run"
        x={270}
        y={414}
        name="LIME DOSING"
        width={75}
      />
      <DosingLabel
        id="prechlorine_run"
        x={451}
        y={423}
        name="PRE CHLORINE"
        width={89}
      />
      <DosingLabel
        id="postchlorine_run"
        x={451}
        y={477}
        name="POST CHLORINE"
        width={92}
      />
      <g data-wtp-fitting="chlorine-header">
        <Pipe
          d="M511 442H534M534 477H510Q500 477 500 487V512Q500 522 510 522H547"
          size={6}
        />
        {[442, 477].map((y) => (
          <g key={y} transform={"translate(512 " + y + ")"}>
            <rect
              x="-1.6"
              y="-15"
              width="3.2"
              height="12"
              fill={paint("steel")}
              stroke="#465965"
              strokeWidth=".6"
            />
            <rect
              x="-7"
              y="-5"
              width="14"
              height="10"
              rx="2"
              fill={paint("blue")}
              stroke="#37516a"
            />
            <ReservoirUnion x={-8} y={0} horizontal scale={0.85} />
            <ReservoirUnion x={8} y={0} horizontal scale={0.85} />
            <ellipse
              cy="-15"
              rx="6.3"
              ry="2.2"
              fill={paint("gold")}
              stroke="#875828"
              strokeWidth=".65"
            />
          </g>
        ))}
      </g>
      <g aria-hidden="true" pointerEvents="none">
        <path
          d="M153 490l12 15h58l23-17-19-15Z"
          fill="#253946"
          opacity=".4"
          filter={paint("cast-shadow")}
        />
        <path
          d="M154 486v9h53l23-14v-9l-23 14Z"
          fill={paint("aluminium")}
          stroke="#59636a"
          strokeWidth=".65"
        />
        <path d="M155 494h51l22-13" fill="none" stroke="#425058" />
      </g>
      <Hit id="alum_run">
        <image
          x="151"
          y="395"
          width="81"
          height="101"
          href="/assets/wtp-cabinet.webp"
        />
      </Hit>
      <g aria-hidden="true" pointerEvents="none" fill="none">
        <path
          d="M153 489v-74l47-17m7 92v-76l22-13M211 478l17-10m-17 2 17-10m-17 2 17-10"
          stroke="#edf1eb"
          strokeWidth=".8"
          opacity=".66"
        />
        <path d="M205 416v74m7-14 14-8" stroke="#454b4f" opacity=".8" />
      </g>
      <Pipe
        d="M575 389H544Q534 389 534 399V481Q534 491 544 491H575M534 442H575"
        size={6}
      />
      <Pipe
        d="M580 381V375Q580 369 586 369H646Q656 369 656 379V461Q656 471 646 471H586Q580 471 580 477V483M656 420H586Q580 420 580 426V434"
        size={5}
      />
      <Joint x={534} y={442} angle={-90} size={6}/>
      <Joint x={656} y={420} angle={90} size={5}/>
      {[389, 442, 491].map((y, i) => (
        <g key={y}>
          <Convey medium="chlorine" id={"chlorine_p"+slot(i+1)+"_run"} d={`M575 ${y}H${i===1?534:544}`} size={3.5}/>
          <ReservoirUnion x={563} y={y} horizontal scale={0.68} />
          <ReservoirUnion x={580} y={y - 11} scale={0.55} />
          <Pump
            x={600}
            y={y}
            scale={0.88}
            id={"chlorine_p" + slot(i + 1) + "_run"}
          />
          <g transform={"translate(598 " + (y + 20) + ") scale(.84)"}>
            <Strip x={0} y={0} w={106} text={"CHLORINE PUMP-" + (i + 1)} />
          </g>
        </g>
      ))}
      <Pipe
        d="M656 441H670M837 416H833Q829 416 829 412V399Q829 389 819 389H680Q670 389 670 399V451Q670 463 682 463H819Q829 463 829 473V488Q829 492 833 492H837"
        size={5}
      />
      <Joint x={656} y={441} angle={-90} size={5}/>
      <Joint x={670} y={441} angle={90} size={5}/>
      <g aria-hidden="true" pointerEvents="none">
        {[409, 485].map((y, row) =>
          [712, 785, 857].map((x) => (
            <g key={x + "-" + y}>
              <ellipse
                cx={x + 7}
                cy={y + 24}
                rx="29"
                ry="6"
                fill={paint("shadow")}
              />
              {x !== 857 && (
                <Pipe
                  d={
                    "M" +
                    (x - 28) +
                    " " +
                    (row ? 463 : 389) +
                    "V" +
                    (y + 3) +
                    "q0 4 4 4h4"
                  }
                  size={5}
                />
              )}
              <ReservoirUnion x={x - 28} y={y - 1} scale={0.54} />
              <image
                x={x - 30}
                y={y - 13}
                width="61"
                height="40"
                href="/assets/wtp-cylinder.webp"
              />
              <path
                d={`M${x - 3} ${y - 11}v-4h14v4`}
                fill="none"
                stroke="#b57a19"
                strokeWidth="1.1"
              />
              <path
                d={`M${x - 20} ${y - 7}q-4 11-1 25m40-25q4 9 0 24`}
                fill="none"
                stroke="#fff0b5"
                strokeWidth="1.1"
                opacity=".8"
              />
            </g>
          )),
        )}
      </g>
      <text
        x="789"
        y="452"
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="14"
        fontWeight="750"
      >
        CHLORINE TANK
      </text>
    </g>
  );
}
function WashWaterTank({
  x,
  y,
  width,
  height,
  variant,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  variant: "wash" | "backwash";
}) {
  const backwash = variant === "backwash";
  const id = backwash ? "backwash_level_pct" : "cwr_level_pct";
  const label = backwash ? "BACKWASH WATER TANK" : "CWR TANK";
  const rim = useId().replace(/[^a-z0-9]/gi, "") + "wash-rim";
  const material = useMaterial();
  const top = backwash ? 17 : 6;
  const floor = backwash ? 45 : 46;
  const inset = backwash ? 12 : 10;
  const pct = useLevelPercent(id);
  const air = pct === null ? 0 : ((floor - top) * (100 - pct)) / 100;
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <clipPath id={`${rim}-frame`}>
          <rect width={width} height={floor + 1} />
        </clipPath>
        <linearGradient id={`${rim}-face`} x2="0" y2="1">
          <stop stopColor="#e2dcd3" />
          <stop offset=".24" stopColor="#bab6b2" />
          <stop offset=".72" stopColor="#a9aaa9" />
          <stop offset="1" stopColor="#939392" />
        </linearGradient>
        <linearGradient id={`${rim}-recess`} x2="0" y2="1">
          <stop stopColor="#374d60" stopOpacity=".87" />
          <stop offset=".65" stopColor="#638a9d" stopOpacity=".65" />
          <stop offset="1" stopColor="#618ea5" stopOpacity=".39" />
        </linearGradient>
      </defs>
      <rect
        x="6"
        y={height - 15}
        width={width - 1}
        height="23"
        rx="5"
        fill="#273642"
        opacity=".31"
        filter={material("cast-shadow")}
        pointerEvents="none"
      />
      <Hit id={id} label={label}>
        <rect
          x="1"
          y={backwash ? 14 : 3}
          width={width - 2}
          height={height - (backwash ? 14 : 3)}
          rx="1.2"
          fill="#c2bdb8"
          stroke="#68737a"
          strokeWidth=".8"
        />
        <Water
          appearance={variant + "_level_pct"}
          x={inset}
          y={top}
          w={width - inset * 2}
          h={floor - top}
          id={id}
        />
        <rect
          x={inset}
          y={top}
          width={width - inset * 2}
          height={air}
          fill={`url(#${rim}-recess)`}
          opacity={backwash ? 0.3 : 1}
          pointerEvents="none"
        />
        <image
          href={`/assets/wtp-${variant}-frame.webp`}
          width={width}
          height={height}
          preserveAspectRatio="none"
          clipPath={`url(#${rim}-frame)`}
          pointerEvents="none"
        />
        <path
          d={`M${inset - 0.5} ${top}v${floor - top}m${width - inset * 2 + 1} -${floor - top}v${floor - top}`}
          fill="none"
          stroke="#708690"
          strokeWidth="1"
          pointerEvents="none"
        />
        <rect
          x="1"
          y={floor}
          width={width - 2}
          height={height - floor}
          fill={`url(#${rim}-face)`}
        />
        <path
          d={`M2 ${floor + 0.5}h${width - 4}M2 ${height - 1}h${width - 4}`}
          fill="none"
          stroke="#e6dbcd"
          strokeWidth=".9"
          pointerEvents="none"
        />
        <text
          x={width / 2}
          y={floor + 11}
          textAnchor="middle"
          fill="#09183c"
          fontSize="10.8"
          fontWeight="780"
        >
          {label}
        </text>
      </Hit>
    </g>
  );
}

function SuctionWake({id,x,surface}:{id:string;x:number;surface:number|null}){
  const run=useDrive(id);
  const level=useReading("cwr_level_pct");
  const meters=useReading("cwr_level_m");
  const valid=level.number!==null || (level.r?.status==="UNMAPPED" && meters.number!==null);
  return run==="RUN" && valid && surface!==null && surface<798
    ? <DrawIn x={x} y={798} scale={Math.min(.78,(798-surface)/12)}/> : null;
}
function Wash({ detail = false }: { detail?: boolean }) {
  return (
    <g>
      <Pipe
        d="M1211 54h42q12 0 12 13v114q0 12-12 12h-44M1265 136H1155"
        size={7}
      />
      <Pipe
        d="M1374 167V150Q1374 141 1383 141H1568Q1580 141 1580 129V65Q1580 53 1568 53H1547M1483 167V141"
        size={5}
      />
      <Convey medium="air" id={detail?"blower02_run":"blower01_run"} d="M1211 54h42q12 0 12 13V136"/>
      <Convey medium="air" id={detail?"blower01_run":"blower02_run"} d="M1209 193H1253Q1265 193 1265 181V136"/>
      <Convey medium="air" id="blower01_run" alternate="blower02_run" d="M1265 136H1155"/>
      <Joint x={1265} y={136} angle={90}/>
      <Joint x={1483} y={141} size={5}/>
      <Blower x={1067} y={18} index={detail ? 2 : 1} />
      <Blower x={1067} y={141} index={detail ? 1 : 2} />
      {[40, 164].map((y) => (
        <image
          key={y}
          x="1228"
          y={y}
          width="28"
          height="38"
          href="/assets/wtp-blower-valve.webp"
          pointerEvents="none"
        />
      ))}
      <text x="1057" y="133" className="wtp-engraved">
        To Filter
      </text>
      <path
        d="M1155 134h-13v-5l-11 7 11 7v-5h13Z"
        fill="#145bae"
        aria-hidden="true"
      />
      <Pipe d="M1520 85V104Q1520 111 1513 111H1500" size={5} />
      <ReservoirUnion x={1520} y={99} scale={0.55} />
      <path d="M1500 107L1492 111L1500 115Z" fill="#145bae" />
      <ReservoirUnion x={1556} y={53} horizontal scale={0.6} />
      <ReservoirUnion x={1539} y={141} horizontal scale={0.54} />
      <text x="1407" y="115" className="wtp-engraved">
        To Filter Bed
      </text>
      <WashWaterTank
        x={1341}
        y={28}
        width={212}
        height={68}
        variant="backwash"
      />
      <Readout x={1445} y={23} id="backwash_level_m" unit="m" />
      <WashWaterTank x={1327} y={185} width={242} height={64} variant="wash" />
      <Readout x={1511} y={207} w={60} id="cwr_level_m" unit="m" />
      <Strip x={1448} y={128} w={124} kind="blue" text="WASH WATER PUMP" />
      {[1398, 1507].map((x, i) => (
        <g key={x} data-wtp-fitting="wash-pump">
          <Pipe d={`M${x - 47} 222V181q0-8 8-8h12`} size={6} />
          <PumpRoute id={"wash_p"+slot(i+1)+"_run"} source="cwr_level_m" size={4}
            d={`M${x-47} 222V181q0-8 8-8h12`}/>
          <PumpRoute id={"wash_p"+slot(i+1)+"_run"} size={3.5}
            d={i ? "M1483 167V141H1568Q1580 141 1580 129V65Q1580 53 1568 53H1547" : "M1374 167V150Q1374 141 1383 141H1568Q1580 141 1580 129V65Q1580 53 1568 53H1547"}/>
          <ReservoirUnion x={x - 24} y={155} scale={0.57} />
          <ReservoirUnion x={x - 37} y={173} horizontal scale={0.6} />
          <ReservoirUnion x={x - 47} y={189} scale={0.68} />
          <ReservoirUnion x={x - 47} y={221} scale={0.59} />
          <Pump
            x={x}
            y={171}
            id={"wash_p" + slot(i + 1) + "_run"}
            label={"Wash water pump " + (i + 1)}
          />
          <text x={x + 8} y="154" textAnchor="middle" className="wtp-engraved">
            {"PUMP-" + (i + 1)}
          </text>
        </g>
      ))}
    </g>
  );
}
function ReservoirUnion({
  x,
  y,
  horizontal = false,
  scale = 1,
}: {
  x: number;
  y: number;
  horizontal?: boolean;
  scale?: number;
}) {
  const material = useMaterial();
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${horizontal ? 90 : 0}) scale(${scale})`}
      aria-hidden="true"
      pointerEvents="none"
    >
      <path
        d="M-6.6-2.4Q0-4 6.6-2.4v4.8Q0 4.1-6.6 2.4Z"
        fill={material("steel")}
        stroke="#606970"
        strokeWidth=".72"
      />
      <path
        d="M-6-1.7q6-1.25 12 0M-4.5.2q4.5 .8 9 0"
        fill="none"
        stroke="#fffdf5"
        strokeWidth=".85"
      />
      <path
        d="M-6 2.1q6 1.55 12 0m-13-3.2v2.8m14-2.8v2.8"
        fill="none"
        stroke="#48545c"
        strokeWidth=".75"
      />
    </g>
  );
}

function Reservoir() {
  const activeFilter = useActiveFilterColumn();
  const level = useLevelPercent("cwr_level_pct");
  const surfaceY = level === null ? null : 809 - (76 * level) / 100;
  const material = useMaterial();
  const suctionSteel = useId().replace(/[^a-z0-9]/gi, "") + "suction-steel";
  const valveShadow = `${suctionSteel}-shadow`;
  const headerSteel = `${suctionSteel}-header`;
  const returnSteel = `${suctionSteel}-return`;
  const headerY = 580;
  const mainHeader = `M607 ${headerY}H85`;
  const returnPipe = "M968 428H932Q918 428 918 442V735Q918 747 906 747H717";
  return (
    <g>
      <defs>
        <linearGradient id={headerSteel} x2="0" y2="1">
          <stop stopColor="#c5c6c5" />
          <stop offset=".16" stopColor="#fafaf6" />
          <stop offset=".29" stopColor="#eef5f7" />
          <stop offset=".5" stopColor="#a6a8a5" />
          <stop offset=".64" stopColor="#7c7c78" />
          <stop offset=".88" stopColor="#666866" />
          <stop offset="1" stopColor="#a0a39d" />
        </linearGradient>
        <linearGradient id={returnSteel} x2="0" y2="1">
          <stop stopColor="#889198" />
          <stop offset=".13" stopColor="#f6f5ee" />
          <stop offset=".31" stopColor="#eff2f5" />
          <stop offset=".52" stopColor="#a4aaae" />
          <stop offset=".79" stopColor="#686a6c" />
          <stop offset="1" stopColor="#505859" />
        </linearGradient>
        <linearGradient id={suctionSteel}>
          <stop stopColor="#384957" />
          <stop offset=".18" stopColor="#8999a4" />
          <stop offset=".43" stopColor="#f6f9f9" />
          <stop offset=".55" stopColor="#d4dbe0" />
          <stop offset=".78" stopColor="#929da5" />
          <stop offset="1" stopColor="#495964" />
        </linearGradient>
        <filter id={valveShadow} x="-20%" y="-35%" width="155%" height="195%">
          <feDropShadow
            dx="5"
            dy="6"
            stdDeviation="3.5"
            floodColor="#33475d"
            floodOpacity=".30"
          />
        </filter>
      </defs>
      <Pipe d={returnPipe} size={14} />
      <g fill="none" aria-hidden="true" pointerEvents="none">
        <path
          d="M718 741.5h184q4 0 6-1v11q-2 .8-6 .8H718Z"
          fill={`url(#${returnSteel})`}
        />
        <path
          d="M966 424H931Q914 424 914 442V735Q914 743 906 743H720"
          stroke="#f8f6ee"
          strokeWidth=".95"
          opacity=".84"
        />
        <path
          d="M922 444V735Q922 751 906 751H720"
          stroke="#48545b"
          strokeWidth="1.25"
          opacity=".83"
        />
        <ReservoirUnion x={918} y={444} scale={1.12} />
        <ReservoirUnion x={931} y={428} horizontal scale={1.05} />
        <ReservoirUnion x={918} y={735} scale={0.97} />
        <ReservoirUnion x={726} y={747} horizontal scale={1.06} />
      </g>
      {activeFilter>=0 && <WaterRoute moving evidence="filter" d={returnPipe} size={8}/>}
      <Pipe d={mainHeader} size={13} />
      <g aria-hidden="true" pointerEvents="none">
        <rect
          x="151"
          y={headerY - 6}
          width="456"
          height="12"
          rx="3"
          fill={`url(#${headerSteel})`}
        />
        <path
          d={`M151 ${headerY - 4.1}h456`}
          fill="none"
          stroke="#f4f6f1"
          strokeWidth=".85"
          strokeOpacity=".62"
        />
        <path
          d={`M153 ${headerY + 5.25}h452`}
          stroke="#566069"
          strokeWidth=".9"
          strokeOpacity=".71"
        />
        <ReservoirUnion x={174} y={headerY} horizontal scale={0.82} />
        <ReservoirUnion x={453} y={headerY} horizontal />
        <ReservoirUnion x={501} y={headerY} horizontal scale={1.08} />
        <image
          href="/assets/wtp-cwr-inlet-valve.webp"
          x="141"
          y={headerY - 25}
          width="49"
          height="40"
        />
        <Pipe d={`M370 ${headerY}V555`} size={6} />
        <PipeFitting x={370} y={headerY} />
        {[481, 542, 594].map((x) => (
          <g key={x} transform={`translate(${x} ${headerY})`}>
            <path
              d="M-8 1q4-2 4-6v-8h8v8q0 4 4 6Z"
              fill={material("aluminium")}
              stroke="#52646f"
              strokeWidth=".65"
            />
            <rect
              x="-2.6"
              y="-23"
              width="5.2"
              height="14"
              fill={material("aluminium")}
            />
            <ReservoirUnion x={0} y={-8} scale={0.7} />
            <path d="M-6-.9h12" stroke="#f0f4f5" strokeWidth="1.1" />
          </g>
        ))}
        <g transform={`translate(606 ${headerY})`}>
          <rect
            x="-4"
            y="-7"
            width="9"
            height="14"
            rx="1.6"
            fill={material("steel")}
            stroke="#697780"
            strokeWidth=".65"
          />
          <path
            d="M1-6V6M-3-4H2"
            fill="none"
            stroke="#e9f3fa"
            strokeWidth=".85"
          />
        </g>
      </g>
      {/* Metered outlets are downstream of the last branch on each header. */}
      <Pipe d="M181 580H85" id="cwr_flow_m3h" size={13} embedded />
      <Pipe d="M557 666V657Q557 646 568 646H817" size={7} />
      <g fill="none" aria-hidden="true" pointerEvents="none">
        <path d="M568 648.3H817" stroke="#525e68" strokeWidth="1.1" />
        <path d="M568 643.7H817" stroke="#edf3f6" strokeWidth=".9" />
        <ReservoirUnion x={653} y={646} horizontal scale={0.65} />
        <Pipe d="M711 646v-16" size={4} />
        <image
          x="701.5"
          y="620"
          width="19"
          height="27"
          href="/assets/wtp-inlet-transmitter.webp"
        />
      </g>
      <Joint x={711} y={646} angle={180} size={5}/>
      <Pipe d="M665 646H817" size={7} id="booster_flow_m3h" embedded />
      {(["cwr_flow_m3h", "booster_flow_m3h"] as const).map((id, index) => (
        <Hit key={id} id={id}>
          <g
            transform={
              index ? "translate(745 646) scale(.73)" : "translate(121 580)"
            }
          >
            <rect
              x="-16"
              y="-9"
              width="32"
              height="18"
              fill={material("steel")}
            />
            {[-17, 13].map((x) => (
              <rect
                key={x}
                x={x}
                y="-13"
                width="5"
                height="26"
                rx="1"
                fill={material("blue")}
              />
            ))}
            <rect
              x="-3"
              y="-17"
              width="6"
              height="8"
              fill={material("steel")}
            />
            <rect
              x="-11"
              y="-29"
              width="22"
              height="14"
              rx="3"
              fill={material("blue")}
            />
            <rect
              x="-7"
              y="-26"
              width="14"
              height="8"
              rx="1"
              fill="#91c6bf"
              stroke="#224453"
            />
          </g>
        </Hit>
      ))}
      <Tank
        x={61}
        y={728}
        w={666}
        h={97}
        id="cwr_level_pct"
        label="CWR TANK"
        frame="cwr-frame"
        brick
      />
      <Pipe d="M65 731h582q7 0 10-3h46q5 0 7 5h38" size={9} />
      <g fill="none" aria-hidden="true" pointerEvents="none">
        <path
          d="M65 728.5h580q6 0 11-3h48q6 0 9 5h35"
          stroke="#fcfbf3"
          strokeWidth="1.25"
        />
        <path
          d="M65 734.6h584q7 0 11-3h40q5 0 7 5h41"
          stroke="#555d65"
          strokeWidth="1.35"
          opacity=".86"
        />
        <ReservoirUnion x={114} y={731} horizontal scale={0.76} />
        <ReservoirUnion x={466} y={731} horizontal scale={0.72} />
        <ReservoirUnion x={698} y={728} horizontal scale={0.8} />
      </g>
      <Readout x={370} y={774} w={66} id="cwr_level_m" unit="m" />
      <rect
        x="182"
        y="524"
        width="162"
        height="47"
        rx="5"
        fill="#f3f7fc"
        stroke="#bfcedb"
      />
      <text x="190" y="542" className="wtp-engraved">
        Flow
      </text>
      <text x="190" y="561" className="wtp-engraved">
        Totalized
      </text>
      <Readout x={291} y={538} w={99} id="cwr_flow_m3h" unit="m³/h" />
      <Readout x={291} y={559} w={99} id="cwr_totalizer_m3" unit="m³" />
      <Hit id="cwr_pressure_bar" label="Clear water header pressure">
        <image
          href="/assets/wtp-inlet-transmitter.webp"
          x="354"
          y="533"
          width="33"
          height="49"
        />
      </Hit>
      <Readout x={416} y={548} w={56} id="cwr_pressure_bar" unit="bar" />
      <Readout dial x={481} y={548} w={46} id="cwr_ph" unit="pH" />
      <Readout dial x={542} y={548} w={46} id="cwr_chlorine_mgl" unit="mg/L" />
      <Readout dial x={594} y={548} w={46} id="cwr_turbidity_ntu" unit="NTU" />
      {[208, 292, 376, 460, 577, 685].map((x, i) => {
        const small = i >= 4,
          unit = small ? "booster_p" + slot(i - 3) : "cwr_p" + slot(i + 1);
        const y = small ? 685 : 677;
        // Centre the valve and header saddle directly over the pump outlet.
        const discharge = x - (small ? 20 : 25);
        const suction = x - (small ? 46 : 48);
        const inletY = y + 1;
        const riser = `M${discharge} ${y}V${small ? (i === 4 ? 666 : 646) : headerY + 3}`;
        return (
          <g key={x} data-wtp-fitting={unit}>
            <SuctionWake id={unit+"_run"} x={suction} surface={surfaceY}/>
            <Pipe
              d={`M${suction} 734V${inletY + 9}q0-9 9-9H${discharge}`}
              size={small ? 9 : 11}
            />
            <g aria-hidden="true" pointerEvents="none">
              <path
                d={`M${suction + 3.8} 733V${inletY + 9}q0-5.2 5.2-5.2H${discharge}`}
                fill="none"
                stroke="#48545e"
                strokeWidth="1.2"
                opacity=".79"
              />
              <ReservoirUnion
                x={suction + 10}
                y={inletY}
                horizontal
                scale={0.72}
              />
              <g transform={`translate(${suction} 0)`}>
                <path
                  d="M-5 731h10v67l-1.4 1.6h-7.2L-5 798Z"
                  fill={`url(#${suctionSteel})`}
                  stroke="#536673"
                  strokeWidth=".7"
                />
                {[733, 750, 774, 794].map((ringY) => (
                  <path
                    key={ringY}
                    d={`M-6 ${ringY}q6 1.8 12 0v3.3q-6 1.8-12 0Z`}
                    fill={`url(#${suctionSteel})`}
                    stroke="#56656d"
                    strokeWidth=".6"
                  />
                ))}
              </g>
            </g>
            {surfaceY !== null && surfaceY < 798 && (
              <rect
                x={suction - 5}
                y={surfaceY}
                width="10"
                height={798 - surfaceY}
                fill="#095b7a"
                opacity=".35"
                pointerEvents="none"
              />
            )}
            <PumpRoute id={unit+"_run"} source="cwr_level_m" size={6}
              d={`M${suction} 798V${inletY+9}q0-9 9-9H${discharge}`}/>
            <Pipe d={riser} size={8} />
            {i===5 && <Joint x={discharge} y={646} size={7}/>}
            <g aria-hidden="true" pointerEvents="none">
              <path
                d={riser}
                transform="translate(2.8 0)"
                fill="none"
                stroke="#555d65"
                strokeWidth="1.1"
                opacity=".74"
              />
              <ReservoirUnion x={discharge} y={y - 25} scale={0.68} />
              {!small && (
                <g transform={`translate(${discharge} ${headerY + 3})`}>
                  <path
                    d="M-6.7-1.4Q-5-.3-4.2 3.4l.3 4.4h7.8l.3-4.4q.8-3.7 2.5-4.8Z"
                    fill={material("aluminium")}
                    stroke="#58636b"
                    strokeWidth=".8"
                  />
                  <path
                    d="M-3.6 7V2q0-2-1.3-3m1.2 8h7.4"
                    fill="none"
                    stroke="#fafcfe"
                    strokeWidth=".9"
                  />
                  <ReservoirUnion x={0} y={8} scale={0.58} />
                </g>
              )}
              {!small ? (
                <image
                  href="/assets/wtp-cwr-discharge-tee.webp"
                  x={discharge - 8}
                  y="593"
                  width="48"
                  height="39"
                  filter={`url(#${valveShadow})`}
                />
              ) : (
                <g
                  transform={`translate(${discharge} 647) scale(.69)`}
                  filter={`url(#${valveShadow})`}
                >
                  <rect
                    x="-2"
                    y="-1.5"
                    width="36"
                    height="6"
                    rx="2"
                    fill={material("steel")}
                    stroke="#41546b"
                    strokeWidth=".75"
                  />
                  <image
                    href="/assets/wtp-branch-valve.webp"
                    x="-8"
                    y="-19"
                    width="50"
                    height="36"
                  />
                  <path
                    d="M17-16v-2h3v2m2 0v-2h3v2m-8 1h8m-4 0v4"
                    fill="none"
                    stroke="#8f7024"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                  <path
                    d="M17-16.5v-2h3v2m2 0v-2h3v2m-8 1h8"
                    fill="none"
                    stroke="#ffe084"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M28 2h8M1 2h5"
                    fill="none"
                    stroke="#cfedff"
                    strokeWidth=".9"
                    opacity=".8"
                  />
                  <ReservoirUnion x={9} y={-1} horizontal scale={0.7} />
                  <ReservoirUnion x={33} y={-1} horizontal scale={0.7} />
                </g>
              )}
              <image
                href="/assets/wtp-suction-flange.webp"
                x={suction - 10}
                y="694"
                width="27"
                height="29"
              />
              <path
                d={`M${suction + 10} 712h7`}
                stroke="#b68d36"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <path
                d={`M${suction + 11} 711.4h5`}
                stroke="#ffde76"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </g>
            <PumpRoute id={unit+"_run"} d={riser} size={5}/>
            <Pump
              x={small ? x : x - 4}
              y={y}
              scale={small ? 0.91 : 0.93}
              id={unit + "_run"}
            />
            <g transform={`translate(${discharge} ${y - (small ? 24 : 30)})`}>
              <rect
                x="0"
                y="-1.5"
                width="10"
                height="3"
                fill={material("steel")}
              />
              <circle
                cx="6"
                r="4"
                fill="#b51f25"
                stroke="#6e2424"
                strokeWidth=".6"
              />
              <circle
                cx="6"
                r="2.6"
                fill="#192d42"
                stroke="#e7eeed"
                strokeWidth=".7"
              />
            </g>
            <Readout
              x={x + (small ? 17 : 12)}
              y={y - (small ? 24 : 30)}
              w={52}
              id={unit + "_pressure_bar"}
              unit="bar"
            />
            <text
              x={small ? x : x - 4}
              y={y + 25}
              className="wtp-engraved"
              textAnchor="middle"
              aria-hidden="true"
              pointerEvents="none"
            >
              {["P1 · 275 kW","P1 · 500 kW","P2 · 500 kW","P2 · 275 kW","P1 · 22 kW","P2 · 22 kW"][i]}
            </text>
          </g>
        );
      })}
      <rect
        x="521"
        y="589"
        width="154"
        height="44"
        rx="5"
        fill="#f3f7fc"
        stroke="#bfcedb"
      />
      <text x="527" y="605" className="wtp-engraved">
        Flow
      </text>
      <text x="527" y="626" className="wtp-engraved">
        Totalized
      </text>
      <Readout x={625} y={601} w={92} id="booster_flow_m3h" unit="m³/h" />
      <Readout x={625} y={622} w={92} id="booster_totalizer_m3" unit="m³" />
      <Readout x={711} y={610} w={62} id="booster_pressure_bar" unit="bar" />
      <Pipe
        d="M547 522H834Q844 522 844 532V660Q844 670 834 670H768Q758 670 758 680V687"
        size={6}
      />
      <Pipe d="M758 721Q758 731 748 731H709Q699 731 699 741V761" size={5} />
      <Hit id="postchlorine_run" label="Post chlorine dosing">
        <image
          x="738"
          y="674"
          width="40"
          height="68"
          href="/assets/wtp-post-chlorine.webp"
        />
        <text x="784" y="712" className="wtp-engraved">
          Post chlorine
        </text>
      </Hit>
    </g>
  );
}
function Sludge() {
  const paint = useMaterial();
  const finish = useId().replace(/[^a-z0-9]/gi, "") + "-gallery";
  const galleryEdges = [1189, 1240, 1292, 1346, 1399, 1452, 1505, 1557, 1605];
  // Common mounting height. The horizontal pump asset is mirrored about its centre.
  const pumpY = 757;
  const returnPumps = [
    [1102, 1138, "recirc_p01_run", true],
    [1224, 1188, "recirc_p02_run", false],
    [1322, 1372, "drying_p01_run", true],
    [1508, 1459, "drying_p02_run", false],
  ] as const;
  const dischargeX = (x: number, left: boolean) => x + (left ? 19 : -19);
  const lastOutlet = dischargeX(returnPumps[3][0], returnPumps[3][3]);
  const galleryLeft = galleryEdges[0];
  const galleryWidth = galleryEdges[galleryEdges.length - 1] - galleryLeft;
  const sludgePumps = [1030, 1128];
  const outlet = (x: number) => x + 18;
  const beds = galleryEdges.slice(0, -1).map((left, index) => {
    const width = galleryEdges[index + 1] - left;
    return { left, width, center: left + Math.round(width / 2) };
  });
  const first = beds[0].center;
  const last = beds[beds.length - 1].center;
  const supplyHeader = `M${outlet(sludgePumps[0])} 684V643a11 11 0 0 1 11-11H${last - 11}a11 11 0 0 1 11 11V647`;
  const galleryReturn = `M${first} 696v5a6 6 0 0 0 6 6H${last}M${last} 696V770a9 9 0 0 1-9 9H1549`;
  return (
    <g>
      <defs>
        <linearGradient id={finish + "-sill"} x2="0" y2="1">
          <stop stopColor="#f8f6ef" />
          <stop offset=".19" stopColor="#ced1cb" />
          <stop offset=".6" stopColor="#979c9a" />
          <stop offset="1" stopColor="#515f63" />
        </linearGradient>
        <linearGradient id={finish + "-post"}>
          <stop stopColor="#697775" />
          <stop offset=".31" stopColor="#f3f1e8" />
          <stop offset=".61" stopColor="#e1e4da" />
          <stop offset="1" stopColor="#617375" />
        </linearGradient>
        <linearGradient id={finish + "-shade"} x2="0" y2="1">
          <stop stopColor="#233d44" stopOpacity=".23" />
          <stop offset=".24" stopColor="#5c777b" stopOpacity="0" />
          <stop offset=".79" stopColor="#b3d3d0" stopOpacity=".07" />
          <stop offset="1" stopColor="#243f45" stopOpacity=".17" />
        </linearGradient>
        <linearGradient id={finish + "-tank-rim"} x2="0" y2="1">
          <stop stopColor="#93918a" />
          <stop offset=".23" stopColor="#f7f6ef" />
          <stop offset=".48" stopColor="#ced1cc" />
          <stop offset=".76" stopColor="#9caaa9" />
          <stop offset="1" stopColor="#667877" />
        </linearGradient>
      </defs>
      {beds.slice(1, -1).map(({ center }) => (
        <Pipe key={center} d={`M${center} 696V707`} size={4.8} />
      ))}
      <Pipe d={galleryReturn} size={6} />
      {beds.slice(1,-1).map(({center})=><Joint key={center} x={center} y={707} size={6} angle={180}/>)}
      <Joint x={last} y={707} size={6} angle={90}/>
      <g aria-hidden="true" pointerEvents="none">
        <ReservoirUnion x={1551} y={779} horizontal scale={0.77} />
        <path
          data-wtp-fitting="drying-return"
          d="M1557 778h15q8 0 8-8v-19"
          fill="none"
          stroke="#f7f6f4"
          strokeWidth="1.2"
          opacity=".85"
        />
      </g>
      <Tank
        x={969}
        y={645}
        w={214}
        h={76}
        id="sludge_level_pct"
        ports={[90, 188, 3]}
        label="SLUDGE TANK"
        brick
      />
      <Pipe d="M962 643H989a9 9 0 0 1 9 9v12" size={7} />
      <ReservoirUnion x={998} y={661} scale={0.78} />
      <g data-wtp-fitting="sludge-header">
        <Pipe d={`M${outlet(sludgePumps[1])} 684V632`} size={7} />
        {beds.slice(0, -1).map(({ center }) => (
          <Pipe key={center} d={`M${center} 632V638`} size={4.8} />
        ))}
        <Pipe d={supplyHeader} size={7} />
        <Convey medium="sludge" id="sludge_p01_run" alternate="sludge_p02_run" d={`M${outlet(sludgePumps[1])} 632H${last-11}a11 11 0 0 1 11 11V647`}/>
        <Joint x={outlet(sludgePumps[1])} y={632}/>
        {beds.slice(0,-1).map(({center})=><Joint key={center} x={center} y={632} size={6}/>)}
        <ReservoirUnion x={1064} y={632} horizontal scale={0.67} />
        <ReservoirUnion x={outlet(sludgePumps[1])} y={640} scale={0.7} />
      </g>
      <Readout x={1097} y={655} w={63} id="sludge_level_m" unit="m" />
      {sludgePumps.map((x, i) => (
        <g key={x} data-wtp-fitting="sludge-pump">
          <Pipe d={`M${x + 24} 691h7a6 6 0 0 1 6 6v5`} size={5.5} />
          <ReservoirUnion x={x + 26} y={691} horizontal scale={0.57} />
          <Convey medium="sludge" id={"sludge_p"+slot(i+1)+"_run"} d={i===0?`M${outlet(x)} 684V643a11 11 0 0 1 11-11H${outlet(sludgePumps[1])}`:`M${outlet(x)} 684V632`} size={4}/>
          <ReservoirUnion x={outlet(x)} y={680} scale={0.72} />
          <Pump
            x={x}
            y={691}
            scale={0.76}
            id={"sludge_p" + slot(i + 1) + "_run"}
            motorOnLeft
          />
        </g>
      ))}
      <g aria-hidden="true" pointerEvents="none">
        <rect
          x={galleryLeft}
          y="664"
          width={galleryWidth}
          height="29"
          rx="1.2"
          fill="#52666d"
          stroke="#74848a"
          strokeWidth="1"
        />
        <path
          d={`M${galleryLeft} 690h${galleryWidth}v8H${galleryLeft}Z`}
          fill={`url(#${finish}-sill)`}
          stroke="#687477"
          strokeWidth=".8"
        />
        <path
          d={`M${galleryLeft + 2} 690.4h${galleryWidth - 4}`}
          stroke="#f8f5ea"
          strokeWidth="1.45"
        />
        <path
          d={`M${galleryLeft + 1} 696h${galleryWidth - 2}`}
          stroke="#4f5a59"
          opacity=".39"
        />
      </g>
      {beds.map(({ left, width: cellWidth, center }) => {
        const nozzle = center - left;
        return (
          <g
            key={left}
            data-wtp-fitting="sludge-bed"
            transform={`translate(${left} 0)`}
            aria-hidden="true"
            pointerEvents="none"
          >
            <rect
              x="3"
              y="664"
              width={cellWidth - 4}
              height="26"
              fill="#6f8c92"
              stroke="#a7b6b4"
              strokeWidth="1.2"
            />
            <image
              x="4"
              y="665"
              width={cellWidth - 6}
              height="24"
              preserveAspectRatio="none"
              href="/assets/wtp-sludge-cell.webp"
            />
            <rect
              x="4"
              y="665"
              width={cellWidth - 6}
              height="24"
              fill={`url(#${finish}-shade)`}
            />
            <Pipe
              d={`M${nozzle} ${center === last ? 647 : 638}V670`}
              size={center === last ? 7 : 4.8}
            />
            <path
              d={`M3 664h${cellWidth - 4}m-${cellWidth - 4} 26h${cellWidth - 4}M4 665v23`}
              fill="none"
              stroke="#eeeee2"
              strokeWidth="1.05"
            />
            <path
              d="M1 661q0-1 1-1h1.4q1 0 1 1v30H1Z"
              fill={`url(#${finish}-post)`}
              stroke="#788480"
              strokeWidth=".55"
            />
            <path
              d={`M2.2 661v30m2.3-21h${cellWidth - 10}`}
              stroke="#eef0e4"
              strokeWidth=".7"
              opacity=".52"
            />
            {center === last ? (
              <ReservoirUnion x={nozzle} y={647} scale={0.7} />
            ) : (
              <ReservoirUnion x={nozzle} y={638} scale={0.51} />
            )}
            <ReservoirUnion x={nozzle} y={669} scale={0.63} />
            <ReservoirUnion x={nozzle} y={697} scale={0.58} />
          </g>
        );
      })}
      <path
        d="M1605 661q0-1 1-1h1.4q1 0 1 1v37h-3.4Z"
        fill={`url(#${finish}-post)`}
        stroke="#788480"
        strokeWidth=".55"
        pointerEvents="none"
        aria-hidden="true"
      />
      <g data-wtp-fitting="open-channel-header">
        {returnPumps.slice(0, -1).map(([x, , id, left]) => (
          <Pipe
            key={id}
            d={`M${dischargeX(x, left)} ${pumpY}V737`}
            size={6.2}
          />
        ))}
        <Pipe
          d={`M1046 737H${lastOutlet - 10}a10 10 0 0 1 10 10V${pumpY}`}
          size={6.2}
        />
        <ReservoirUnion x={1056} y={737} horizontal scale={0.67} />
        {returnPumps.map(([x, , id, left], i) => {
          const port = dischargeX(x, left);
          return (
            <g key={id}>
              {i < 3 && (
                <path
                  d={`M${port - 3} 741h6`}
                  stroke="#849398"
                  strokeWidth="1.1"
                />
              )}
              <ReservoirUnion x={port} y={748} scale={0.64} />
            </g>
          );
        })}
      </g>
      <Tank
        x={1077}
        y={768}
        w={172}
        h={56}
        id="recirc_level_pct"
        ports={[53, 103, 7]}
        label="RECIRCULATION TANK"
        brick
      />
      <Tank
        x={1293}
        y={768}
        w={253}
        h={56}
        id="drying_level_pct"
        ports={[71, 158, 7]}
        label="SLUDGE DRYING BED (SDB) TANK"
        brick
      />
      <Pipe d="M1046 781H1095Q1102 781 1102 788V792" size={6} />
      <Joint x={1549} y={779} angle={90} size={6} union/>
      <ReservoirUnion x={1056} y={781} horizontal scale={0.67} />
      <Pipe d="M1549 779H1526Q1520 779 1520 785V790" size={6} />
      {[
        [1077, 172],
        [1293, 253],
      ].map(([x, width]) => (
        <g
          key={x}
          transform={`translate(${x} 0)`}
          aria-hidden="true"
          pointerEvents="none"
        >
          <path
            d={`M-2 769h${width + 4}v4H-2Z`}
            fill={`url(#${finish}-tank-rim)`}
            stroke="#6a7776"
            strokeWidth=".55"
          />
          <path
            d={`M0 769.7h${width}M7 773v35h${width - 14}v-35`}
            fill="none"
            stroke="#e7e7da"
            strokeWidth="1.1"
            opacity=".94"
          />
          <path
            d={`M8.7 774v32.8h${width - 17.4}V774`}
            fill="none"
            stroke="#405962"
            strokeWidth="1.03"
            opacity=".8"
          />
          <path
            d={`M1 773.9v48h${width - 2}v-48`}
            fill="none"
            stroke="#613f35"
            strokeWidth="1.1"
            opacity=".62"
          />
          <path
            d={`M2 820.8h${width - 4}`}
            stroke="#aa6856"
            strokeWidth="1.1"
            opacity=".58"
          />
        </g>
      ))}
      {returnPumps.map(([x, suction, id, motorOnLeft]) => {
        const towardPump = motorOnLeft ? -1 : 1;
        const port = x - towardPump * 26;
        return (
          <g key={id} data-wtp-fitting={id}>
            <Pipe
              d={`M${suction} 801V${pumpY + 7}a7 7 0 0 ${motorOnLeft ? 0 : 1} ${7 * towardPump} -7H${port}`}
              size={6.2}
            />
            <PumpRoute id={id} source={id.startsWith("recirc")?"recirc_level_m":"drying_level_m"} size={4}
              d={`M${suction} 801V${pumpY+7}a7 7 0 0 ${motorOnLeft?0:1} ${7*towardPump} -7H${port}`}/>
            <PumpRoute id={id} size={4}
              d={`M${dischargeX(x,motorOnLeft)} ${pumpY}V737H1046`}/>
            <ReservoirUnion
              x={port - towardPump * 2}
              y={pumpY}
              horizontal
              scale={0.61}
            />
            <g aria-hidden="true" pointerEvents="none">
              <rect
                x={suction - 3.65}
                y="778"
                width="7.3"
                height="1.8"
                rx=".45"
                fill="#d4dfdc"
                stroke="#61777e"
                strokeWidth=".45"
              />
              <path
                d={`M${suction - 1.2} 774v24.8m-1.7 1.7h5.8`}
                stroke="#edf6ee"
                strokeWidth=".95"
              />
            </g>
            <Pump
              x={x}
              y={pumpY}
              id={id}
              scale={0.82}
              motorOnLeft={motorOnLeft}
            />
          </g>
        );
      })}
      <Readout x={1163} y={792} w={40} id="recirc_level_m" unit="m" />
      <Readout x={1416} y={792} w={57} id="drying_level_m" unit="m" />
      {["TO OPEN", "FROM"].map((name, i) => (
        <g key={name} transform={`translate(978 ${737 + i * 44})`}>
          <path
            d="M0 2 12-10H63L75 2 63 14H12Z"
            fill="#514333"
            opacity=".35"
            filter={paint("cast-shadow")}
          />
          <path
            d="M0 0 12-12H63L75 0 63 12H12Z"
            fill={paint("yellow-plate")}
            stroke="#ca911f"
          />
          <path d="M4-1 13-9h48" fill="none" stroke="white" opacity=".7" />
          <text
            x="38"
            y="-1"
            textAnchor="middle"
            fontWeight="800"
            fontSize="9"
            fill="#152639"
          >
            {name}
            <tspan x="38" dy="10">
              {i === 0 ? "CHANNEL" : "FILTER BED"}
            </tspan>
          </text>
        </g>
      ))}
    </g>
  );
}

function GroundShadows({ prefix }: { prefix: string }) {
  const blur = prefix + "ground-shadows";
  const feet = prefix + "equipment-contact-shadows";
  return (
    <g aria-hidden="true" pointerEvents="none" className="wtp-ground-shadows">
      <defs>
        <filter id={blur} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id={feet} x="-12%" y="-90%" width="124%" height="280%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
      </defs>
      <g
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        filter={`url(#${blur})`}
      >
        <path d="M471 214h468" strokeWidth="23" opacity=".46" />
        <path d="M939 208q17 1 17 20v59" strokeWidth="17" opacity=".24" />
        <path d="M276 305h674m-363 48h166" strokeWidth="18" opacity=".25" />
        <path d="M697 432h190m-190 77h190" strokeWidth="18" opacity=".34" />
        <path d="M1083 113h126" strokeWidth="20" opacity=".09" />
        <path d="M1083 236h126" strokeWidth="20" opacity=".16" />
        <path d="M1354 96h191m-207 157h222" strokeWidth="20" opacity=".15" />
        <path
          d="M911 441q12 4 12 19v272q0 25-25 25H728v68"
          strokeWidth="20"
          opacity=".34"
        />
        <path d="M972 605h675" strokeWidth="21" opacity=".36" />
        <path
          d="M1201 707h404m-627 21h197m-87 99h151m72 0h233"
          strokeWidth="17"
          opacity=".29"
        />
      </g>
      <g
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        filter={`url(#${feet})`}
      >
        <path d="M1077 111h139" strokeWidth="4.5" opacity=".13" />
        <path d="M1077 234h139" strokeWidth="4.5" opacity=".21" />
        <path d="M1349 95h199m-215 155h229" strokeWidth="5.5" opacity=".25" />
        <path d="M157 500h64m468 3h188" strokeWidth="5" opacity=".32" />
      </g>
    </g>
  );
}

const views: Record<WtpZone, string> = {
  inlet: "0 0 420 377",
  clf: "375 0 592 352",
  chemical: "142 362 756 159",
  filter: "941 251 728 372",
  blower: "1050 0 537 255",
  cwr: "50 520 879 308",
  sludge: "953 622 664 207",
};
const equipmentViews: Record<string, string> = {
  cwr_p01: "106 575 185 234",
  cwr_p02: "186 575 185 234",
  cwr_p03: "277 575 185 234",
  cwr_p04: "356 575 185 234",
  booster_p01: "477 589 190 222",
  booster_p02: "580 589 190 222",
  flash: "547 205 214 154",
  aeration: "83 182 327 190",
  blower01: "1051 6 232 131",
  blower02: "1051 137 232 131",
  wash: "1310 119 273 139",
  backwash: "1324 5 241 112",
  chlorine: "488 373 196 150",
  recirc: "1060 722 211 108",
  drying: "1280 722 318 108",
};

function ClarifierManifold() {
  return (
    <g>
      <g
        pointerEvents="none"
        aria-hidden="true"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Pipe d="M465 159v25q0 13 14 13h454" size={17.5} tone="aqua" />
        <path
          d="M458 164v20q0 20 21 20h454"
          stroke="#006684"
          strokeWidth="1.8"
          opacity=".8"
        />
        <path
          d="M466 164v20q0 13 13 13h454"
          stroke="#1cdcf9"
          strokeWidth="5.4"
          opacity=".87"
        />
        <path
          d="M464 164v20q0 10.8 15 10.8H932"
          stroke="#a8f8ff"
          strokeWidth="2.25"
          opacity=".96"
        />
        <path d="M475 199h460" stroke="#1bd9f2" strokeWidth="4" opacity=".76" />
        <path
          d="M466 164v20q0 13 13 13h451"
          stroke="#f1ffff"
          strokeWidth="1.55"
          opacity=".92"
        />
        <path
          d="M475 204.7h460"
          stroke="#075f83"
          strokeWidth="1"
          opacity=".76"
        />
      </g>
    </g>
  );
}

function ClarifierFilterFeed() {
  const join = useId().replace(/[^a-z0-9]/gi, "") + "filter-feed-join";
  const feedBend = "H934Q945.5 197 945.5 208.5V281Q945.5 292 956.5 292";
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${join}-fade`}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".24" stopColor="white" />
          <stop offset=".73" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask
          id={join}
          x="913"
          y="186"
          width="65"
          height="117"
          maskUnits="userSpaceOnUse"
        >
          <rect
            x="913"
            y="186"
            width="65"
            height="117"
            fill={`url(#${join}-fade)`}
          />
        </mask>
      </defs>
      <g
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        mask={`url(#${join})`}
      >
        <path
          d="M924 188h11c13 0 22 8 22 21v70q0 4 5 4h10v16h-50v-15h7q5 0 5-5v-70q0-6-6-6h-4Z"
          fill="#078fb7"
          stroke="#087da1"
          strokeWidth=".8"
        />
        <path
          d={`M928 197${feedBend}H968`}
          stroke="#0cb6d7"
          strokeWidth="15"
          strokeLinecap="butt"
        />
        <path
          d="M924 192h12q17 0 17 17v70q0 9 10 9h8"
          stroke="#49e4f6"
          strokeWidth="4"
        />
        <path
          d="M921 292h52m-28-83v71q0 9-10 9h-15"
          stroke="#24cee9"
          strokeWidth="8"
        />
        <path
          d="M926 191.6h8q17 0 20 14M944.5 208v67q0 12-9 12h-14m27-76v66q0 10 12 10h13"
          stroke="#aef5ff"
          strokeWidth="2.25"
        />
        <path
          d="M936 203q6 2 6 7v67m-22 11h15m24-.7h13"
          stroke="#ecffff"
          strokeWidth="1.25"
        />
        <path
          d="M922 297h50M956 209v67"
          stroke="#087ca4"
          strokeWidth="1"
          opacity=".8"
        />
      </g>
      <Pipe
        d={`M851 197${feedBend}H975`}
        size={15}
        tone="aqua"
        id="clarified_flow_m3h"
        embedded
      />
    </g>
  );
}

function ClarifierInstruments() {
  const {state}=useContext(SceneData);
  const columns=['01','02','03'];
  const rows=['level_pct','agitator01_run','agitator02_run','agitator03_run','agitator04_run']
    .map((suffix,i)=>({
      label:i?'Agitator '+i:'Level',
      ids:columns.map(n=>('clf'+n+'_'+suffix) as WtpSignalId),
    })).filter(row=>row.ids.some(id=>state?.signals[id] && state.signals[id].status!=='UNMAPPED'));
  if(!rows.length) return null;
  return <g transform="translate(24 22)" data-clf-instruments="" fontSize="12" fontWeight="700" fill="#123557">
    <rect width="330" height={32+rows.length*24} rx="8" fill="#f8fbff" stroke="#b8cfe2"/>
    {columns.map((n,i)=><text key={n} x={121+i*81} y="18" textAnchor="middle">CLF {n}</text>)}
    {rows.map(({label,ids},i)=><g key={label} transform={`translate(0 ${39+i*24})`}>
      <text x="10" y="4">{label}</text>
      {ids.map((id,j)=>{
        const value=state?.signals[id]?.status==='UNMAPPED'?'—':equipmentReading(id,state);
        return <Hit key={id} id={id}><rect x={83+j*81} y="-10" width="76" height="20" rx="4" fill={value==='RUN'?'#007457':value==='TRIP'?'#b42318':'#173854'}/>
          <text x={121+j*81} y="4" fontSize={value.length>8?9:12} fill="white" textAnchor="middle">{value}</text>
        </Hit>
      })}
    </g>)}
  </g>
}

export function WtpScene({
  section,
  state,
  focus,
  onSelect,
}: {
  state: WtpLiveState | null;
  focus?: string;
  section?: WtpZone;
  onSelect?: (id: WtpSignalId) => void;
}) {
  const prefix = "wtp" + useId().replace(/[^a-z0-9]/gi, "");
  const zone =
    section ??
    (focus
      ? Object.hasOwn(views, focus)
        ? (focus as WtpZone)
        : signalZone(focus as WtpSignalId)
      : null);
  let view = zone ? views[zone] : "8 0 1656 831";
  if (focus && focus !== zone) {
    const equipment = focus.match(/^(?:cwr|booster)_p\d+|^[a-z]+\d*/)?.[0];
    if (equipment && Object.hasOwn(equipmentViews, equipment))
      view = equipmentViews[equipment];
  }
  if (!section && focus?.startsWith("filter") && /^filter[0-9]/.test(focus))
    view = filterLeftEdges[Number(focus.slice(6, 8)) - 1] - 28 + " 248 144 365";
  if (focus?.startsWith("clf0"))
    view = 365 + (Number(focus.slice(3, 5)) - 1) * 190 + " 5 205 183";
  const bed = Number(focus?.match(/^filter(\d+)/)?.[1]);
  const bedView =
    !!bed && !focus?.includes("outlet") && (section === "filter" || bed > 8);
  if (section === "chemical" || /^(lime|alum)0/.test(focus ?? ""))
    view = "0 0 885 535";
  if (section === "filter" && !focus) view = "0 0 982 446";
  if (bedView)
    view = 4 + ((bed - 1) % 8) * 119 + " " + (bed > 8 ? 210 : 0) + " 124 236";
  if (section === "chemical" && focus) {
    const tank = focus.match(/^(alum|lime)(0[12])/);
    if (tank)
      view =
        [104, 304, 579, 779][
          (tank[1] === "lime" ? 2 : 0) + Number(tank[2]) - 1
        ] -
        98 +
        " 10 196 308";
    else if (focus.startsWith("chlorine") || focus.includes("chlorine"))
      view = "0 320 885 215";
  }
  if (section === "cwr" && !focus) view = "36 493 948 343";
  if (section === "clf" && !focus) view = "0 -4 996 396";
  if (section === "blower" && focus?.startsWith("cwr_"))
    view = equipmentViews.wash;
  if (section === "blower" && focus?.startsWith("blower")) view = focus.startsWith("blower02") ? equipmentViews.blower01 : equipmentViews.blower02;
  if (section === "blower" && !focus) view = "1040 -10 566 274";
  if (section === "sludge" && !focus) view = "0 0 1000 495";
  return (
    <SceneData.Provider value={{ state, select: onSelect, prefix }}>
      <svg
        viewBox={view}
        data-testid="wtp-scene"
        role="group"
        aria-label="Gandhisagar water treatment process"
        className="wtp-scene"
      >
        <MaterialDefs prefix={prefix} />
        {bedView ? (
          <Bed index={bed} />
        ) : section === "filter" && !focus ? (
          <FilterSection />
        ) : section === "chemical" || /^(lime|alum)0/.test(focus ?? "") ? (
          <ChemicalHouse />
        ) : section === "blower" ? (
          <>
            <Wash detail />
          </>
        ) : section === "cwr" ? (
          <>
            <Reservoir />
            <Strip x={908} y={510} w={120} text="FROM FILTERS" kind="blue" />
          </>
        ) : section === "sludge" ? (
          focus ? <Sludge /> : <SludgeDetail />
        ) : (
          <>
            {!section && <GroundShadows prefix={prefix} />}
            {section === "clf" ? <Inlet fountainOnly /> : <Inlet />}
            <Pipe
              d="M504 153 538 194q10 19 23 26l30 22q12 8 12 19v15M809 153l-31 37q-7 19-18 28l-35 24q-13 9-13 19v15"
              size={9}
            />
            <ClarifierManifold />
            {[530, 720, 909].map((x) => (
              <g key={x}>
                <Pipe d={`M${x} 54h49`} size={8} />
                <path d={`M${x + 49} 49l10 5-10 5Z`} fill="#1377ca" />
              </g>
            ))}
            {[551, 741, 934].map((x) => (
              <PipeFitting key={x} x={x} y={54} handwheel />
            ))}
            {[467, 656, 845].map((x, i) => (
              <Clarifier detailed key={x} x={x} index={i + 1} />
            ))}
            <Mixer detail={section==="clf" && !focus} />
            {section === "clf" && [554,744,935].map(x => <text key={x} textAnchor="middle" x={x} y={14} className="wtp-engraved" style={{fontSize:9}}>SLUDGE SUMP</text>)}
            {!section && <Strip x={838} y={272} w={116} text="BYPASS CHANNEL" />}
            {section === "clf" ? (
              <>
                {!focus && <ClarifierInstruments/>}
                <ClarifierFilterFeed />
                <Strip x={921} y={174} w={106} text="TO FILTER BED" kind="blue" />
                <Strip x={835} y={272} w={122} text="BYPASS CHANNEL" />
                <Strip x={82} y={377} w={100} text="FROM INTAKE" />
                {(["alum_run", "lime_run", "prechlorine_run"] as const).map(
                  (id, i) => (
                    <g key={id}>
                      <Pipe
                        d={`M${329 + i * 95} 291V332`}
                        size={5}
                        tone="gold"
                      />
                      <DosingLabel
                        width={90}
                        x={329 + i * 95}
                        y={340}
                        id={id}
                        name={["ALUM", "LIME", "PRE CHLORINE"][i]}
                      />
                    </g>
                  ),
                )}
              </>
            ) : (
              <>
                <Wash />
                <Chemical />
                <Reservoir />
                <FilterBank />
                <ClarifierFilterFeed />
                <Sludge />
              </>
            )}
          </>
        )}
      </svg>
    </SceneData.Provider>
  );
}
