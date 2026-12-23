import { ChlorineSupply } from "./Convey.js";
import { BlowerAirLine, Convey } from "./Convey.js";
import { DrawIn, SurfaceWake } from "../process/FluidDetails.js";
import { Circulation } from "./Circulation.js";
import { Joint } from "./WtpEquipment.js";
import { WaterRoute } from "../process/WaterMotion.js";
import { TurbineParts, VerticalTurbinePump } from "../intake/VerticalTurbinePump.js";
import { available } from "../intake/readings.js";
import "./wtpIntake.css";
import { SludgeDetail } from "./SludgeDetail.js";
import { SampleAge } from "./SampleAge.js";
import { useLiveTelemetryStore } from "../live/useLiveTelemetry.js";
import { useNavigate } from "react-router-dom";
import {
  ChemicalHouse,
  DosingBank,
  FilterSection,
  Bed,
} from "./WtpSections.js";
import {
  createContext,
  memo,
  useContext,
  useId,
  useMemo,
  type CSSProperties,
} from "react";
import type {
  IntakeLiveState,
  WtpLiveState,
  WtpSignalId,
} from "@dbl-scada/contracts";
import {
  SceneData,
  MaterialDefs,
  Part,
  useActiveFilterColumn,
  useWashBeds,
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
  ValveIndicator,
  useReading,
  useLevelPercent,
} from "./WtpEquipment.js";
import { Clarifier, Blower, FilterBank } from "./WtpUnits.js";
import {
  equipmentReading,
  valvePosition,
  plantStatus,
  signalLabel,
  signalZone,
  type WtpZone,
} from "./wtpReadings.js";
import {
  BypassGate,
  ClarifierFeeds,
  ClarifierManifold,
} from "./TreatmentFlow.js";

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
  const agitated =
    inletFlow !== null && inletFlow > 0 && displayedLevel !== null;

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
        <rect
          x={basin.x}
          y={basin.y}
          width={basin.w}
          height={floor + 17 - basin.y}
          fill={paint("sill")}
          stroke="#53616a"
          strokeWidth=".65"
        />
        <path
          d={`M${basin.x} ${floor + 17}h${basin.w}l-5 2H${basin.x + 5}Z`}
          fill="#46515b"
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

const intakeEvidence = createContext<IntakeLiveState | null>(null);

function towardWtp(intake: IntakeLiveState | null, flow: number | null) {
  return intake?.flowDirection === "away_from_wtp" && flow !== null
    ? -flow
    : flow;
}

function inletBranch(
  index: number,
  state: WtpLiveState | null,
  intake: IntakeLiveState | null,
  header: number | null,
) {
  const id = ("inlet_p" + slot(index) + "_run") as WtpSignalId;
  const branch =
    intake?.signals[
      `p${slot(index)}_flow_m3h` as keyof IntakeLiveState["signals"]
    ];
  const status = equipmentReading(id, state);
  const running = status === "RUN";
  // A fitted branch meter overrides the illustration based on RUN and the main meter.
  const hydraulic =
    running &&
    (!branch || branch.status === "UNMAPPED"
      ? (towardWtp(intake, header) ?? 0) > 0
      : available(branch) &&
        typeof branch.value === "number" &&
        branch.value > 0);
  return { id, status, running, hydraulic };
}

function InletHeader() {
  const { state } = useContext(SceneData);
  const intake = useContext(intakeEvidence);
  const meter = useReading("inlet_flow_m3h").number;
  const header = towardWtp(intake, meter);
  // The WTP drawing is mirrored: the capped leg right of the last
  // delivering pump stays full. The two station meters meet at the union.
  let last = -1;
  if (header !== null && header > 0) {
    inletPumps.forEach((_, i) => {
      if (inletBranch(i + 1, state, intake, meter).hydraulic) last = i;
    });
  }
  const start = inletPumps[Math.max(0, last)] - 27;
  const route = "H44Q27 45 27 62V340Q27 362 46 362H65";
  const schematic = intake?.flowDirection === "unconfirmed";
  return (
    <g data-wtp-route="intake-header">
      <Pipe d={"M332 45" + route} size={15} />
      <WaterRoute d={"M332 45" + route} evidence="header" size={10.8} />
      {header !== null && header !== 0 && (!schematic || last >= 0) && (
        <WaterRoute
          d={`M${start} 45` + route}
          evidence={schematic ? "pump" : "meter"}
          size={10.8}
          speed={2.25}
          moving
          waveOnly
          reverse={header < 0}
        />
      )}
    </g>
  );
}

function InletMotor({ x, index }: { x: number; index: number }) {
  const { state, prefix } = useContext(SceneData);
  const { id, status, running, hydraulic } = inletBranch(
    index,
    state,
    useContext(intakeEvidence),
    useReading("inlet_flow_m3h").number,
  );
  const paint = useMaterial();
  const materials = {
    "--intake-post": paint("aluminium"),
    "--intake-metal": paint("steel"),
    "--intake-branch-steel": paint("steel"),
  } as CSSProperties;
  const badge = running
    ? "#087841"
    : status === "TRIP"
      ? "#a33e06"
      : status === "OFF"
        ? "#b91c2c"
        : "#34465c";
  return (
    <Hit id={id}>
      <g
        transform={`translate(${x} 0)`}
        data-wtp-drive={id}
        data-running={running}
        style={materials}
      >
        <WaterRoute
          d="M-7 107H-18Q-27 107-27 98V45"
          size={4}
          moving={hydraulic}
          speed={3.4}
        />
        {/* Align the Intake discharge casting at y=414 with this branch at y=107. */}
        <g transform="translate(0 107) scale(.24 .208) translate(0 -414)">
          <VerticalTurbinePump
            parts={prefix + "-vt"}
            x={0}
            strainerXOffset={0}
            status={status}
            hydraulic={hydraulic}
            animateImpeller={false}
            detail
          />
        </g>
        {hydraulic && <DrawIn x={0} y={153} scale={0.48} />}
        <rect
          x="-19"
          y="111"
          width="38"
          height="11"
          rx="3"
          fill={badge}
          stroke="#fff"
          strokeWidth=".6"
        />
        <text
          y="119"
          textAnchor="middle"
          fontSize="7"
          fontWeight="800"
          fill="white"
        >
          {status}
        </text>
      </g>
    </Hit>
  );
}

// Scope the shared Intake readings to the pump bank. The fountain has its own WTP meter.
function IntakeBank({ children }: React.PropsWithChildren) {
  const ctx = useContext(SceneData);
  const navigate = useNavigate();
  const intake = useLiveTelemetryStore((s) =>
    s.wsConnected ? s.intake : null,
  );
  const plant = ctx.state;
  if (
    plant?.isDemo ||
    (plant && plant.signals.inlet_p01_run.status !== "UNMAPPED")
  )
    return <>{children}</>;
  const state =
    plant && intake && !intake.isDemo
      ? {
          ...plant,
          signals: {
            ...plant.signals,
            inlet_flow_m3h: intake.signals.flow_m3h,
            inlet_totalizer_m3: intake.signals.totalizer_m3,
            inlet_pressure_bar: intake.signals.header_pressure_bar,
          },
        }
      : null;
  if (state && intake)
    for (const n of ["01", "02", "03", "04"] as const) {
      state.signals[`inlet_p${n}_run`] = intake.signals[`p${n}_run`];
      state.signals[`inlet_p${n}_trip`] = intake.signals[`p${n}_trip`];
      state.signals[`inlet_p${n}_pressure_bar`] = intake.signals[`pt${n}_bar`];
    }
  const intakeStatus =
    state && intake && !intake.isDemo ? plantStatus(intake, true) : null;
  const intakeStaleOrOffline =
    intakeStatus === "STALE" || intakeStatus === "OFFLINE";
  const intakeBankTitle = intakeStaleOrOffline
    ? `Intake Well — ${intakeStatus}`
    : undefined;
  return (
    <SceneData.Provider
      value={{
        ...ctx,
        state,
        select: ctx.select ? () => navigate("/intake") : undefined,
      }}
    >
      <intakeEvidence.Provider value={state ? intake : null}>
        <g data-intake-bank="true" aria-label={intakeBankTitle}>
          {intakeBankTitle && <title>{intakeBankTitle}</title>}
          {children}
          {intakeStaleOrOffline && intake?.sampledAt && (
            <g data-intake-age-badge="true" pointerEvents="none">
              <rect
                x="111"
                y="205"
                width="64"
                height="12"
                rx="3"
                fill="#475569"
                fillOpacity="0.92"
              />
              <text
                x="143"
                y="213.5"
                textAnchor="middle"
                fontSize="6.8"
                fontWeight="700"
                fill="#f8fafc"
              >
                {intakeStatus} ·{" "}
                <SampleAge compact sampledAt={intake.sampledAt} />
              </text>
            </g>
          )}
        </g>
      </intakeEvidence.Provider>
    </SceneData.Provider>
  );
}

function Inlet({ fountainOnly = false }: { fountainOnly?: boolean }) {
  const { prefix } = useContext(SceneData);
  const finish = useMaterial();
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
      <g data-wtp-route="intake-to-fountain">
        <Pipe
          d={`M${fountainOnly ? 35 : 65} 362H203Q222 362 222 343V287`}
          id="inlet_flow_m3h"
          size={15}
          tone="aqua"
        />
      </g>
      {!fountainOnly && (
        <IntakeBank>
          <TurbineParts id={prefix + "-vt"} />
          <InletHeader />
          <ReservoirUnion x={334} y={45} horizontal scale={1.33} />
          <ReservoirUnion x={27} y={323} scale={1.28} />
          <ReservoirUnion x={65} y={362} horizontal scale={1.28} />
          <InletBasin />
          <text x="143" y="198" textAnchor="middle" className="wtp-engraved">
            INTAKE WELL
          </text>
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
                <Pipe
                  d={`M${takeoffX} 45V98Q${takeoffX} 107 ${takeoffX + 9} 107H${x - 7}`}
                  size={6}
                />
                <Joint x={takeoffX} y={45} size={8} />
                <ReservoirUnion x={takeoffX} y={55} scale={0.66} />
                <ReservoirUnion x={takeoffX} y={92} scale={0.59} />
                <ReservoirUnion x={x - 13} y={107} horizontal scale={0.58} />
                <InletMotor x={x} index={i + 1} />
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
        </IntakeBank>
      )}
      <defs>
        <clipPath id={basinClip}>
          <path d="M161 257h119v33h-34v52h-47v-52h-38Z" />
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
          {waterline !== null && waterline > 286 && waterline < 338 && (
            <SurfaceWake x={222} y={waterline} scale={0.62} />
          )}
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
      <g stroke="#6a757a" strokeWidth=".55">
        <path
          d="M156 251h8v39h-8zM274 251h8v39h-8zM195 289h8v57h-8zM239 289h8v57h-8z"
          fill={finish("masonry")}
        />
        <path
          d="M157 286h46v5h-46zM239 286h43v5h-43zM195 340h52v8h-52zM164 255h110v4H164z"
          fill={finish("steel")}
        />
      </g>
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
      <ReservoirUnion x={222} y={349} scale={1.32} />
      <Strip x={160} y={240} w={137} text="AERATION FOUNTAIN" />
      <g data-wtp-quality="raw-water">
        <rect
          className="wtp-reading-panel"
          x="43"
          y="258"
          width="107"
          height="88"
          rx="6"
          fill="#f3f7fb"
          stroke="#c4d4e2"
          pointerEvents="none"
        />
        {(["aeration_ph", "aeration_turbidity_ntu"] as const).map((id, i) => (
          <g key={id} transform={`translate(0 ${i * 42})`}>
            <text
              x={96.5}
              y={271}
              textAnchor="middle"
              className="wtp-engraved"
              style={{ fontSize: 10 }}
            >
              {signalLabel(id)}
            </text>
            <Readout
              id={id}
              label={signalLabel(id)}
              x={96.5}
              y={285}
              w={97}
              unit={i ? "NTU" : "pH"}
            />
          </g>
        ))}
      </g>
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
          className="wtp-reading-panel"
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
function Mixer() {
  const status = useDrive("flash_mixer_run");
  const inletFlow = useReading("inlet_flow_m3h").number;
  const running = status === "RUN";
  const { number: level, r: flashSignal } = useReading("flash_level_pct");
  const displayedLevel = useLevelPercent("flash_level_pct");
  const turbulenceId = useId().replace(/[^a-z0-9]/gi, "") + "mixer";
  const bladeFinish = `${turbulenceId}-blade`;
  const shaftFinish = `${turbulenceId}-shaft`;
  const concreteFinish = `${turbulenceId}-concrete`;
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
        <rect x="245" y="296" width="717" height="11" fill={paint("sill")} />
      </g>
      <Pipe d="M274 291H574" id="inlet_flow_m3h" size={14} tone="aqua" />
      <ReservoirUnion x={280} y={291} horizontal scale={1.28} />
      <Pipe d="M733 291H950" size={14} tone="aqua" />
      <BypassGate />
      <Strip x={861} y={272} w={126} text="BYPASS CHANNEL" />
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
        {(inletFlow ?? 0) > 0 &&
          (level !== null || flashSignal?.status === "UNMAPPED") &&
          waterHeight > 0 && (
            <svg
              x={582}
              y={waterline}
              width={149}
              height={waterHeight}
              overflow="hidden"
              pointerEvents="none"
              data-flash-inlet=""
            >
              <title>Inlet water movement · independent of mixer RUN</title>
              <path
                className="flash-current"
                d="M-3 9Q20 4 37 11T78 9M-5 15Q16 10 34 16T95 12M-5 22Q20 17 31 21T63 21"
                fill="none"
                stroke="#b9f8eb"
                strokeWidth="1.6"
                opacity=".67"
                strokeLinecap="round"
                strokeDasharray="14 9 3 7"
              />
            </svg>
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
      </g>
      {running &&
        (level !== null || flashSignal?.status === "UNMAPPED") &&
        waterline < 303 && (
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
        <Strip x={703} y={224} w={50} text={status} />
        <g data-wtp-drive="flash_mixer_run" data-running={running}>
          <path
            d="M655.4 242h7.2v60.6q-3.6 1.4-7.2 0Z"
            fill={`url(#${shaftFinish})`}
            stroke="#536b72"
            strokeWidth=".6"
          />
          <path d="M655 255h8v5l-1.4 2.5h-5.2L655 260Z" fill={paint("steel")} />
          <path d="M655 259.5h8" stroke="#647981" strokeWidth=".65" />
          <Part
            name="motor"
            transform="translate(659 238) rotate(-90) scale(1 1.03)"
            status={status}
          />
          <ellipse
            cx="659"
            cy="308"
            rx="23"
            ry="4.5"
            fill="#123641"
            opacity=".45"
          />
          {running &&
            (level !== null || flashSignal?.status === "UNMAPPED") &&
            waterline < 303 && (
              <g clipPath={`url(#${turbulenceId}-clip)`}>
                <g transform="translate(659 302) scale(1.21 .52)">
                  <Circulation kind="flash" />
                </g>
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
// Only feedback on the dedicated chlorine line can confirm its routing.
function DosingFeed({ id, d }: { id: string; d: string }) {
  const line = id === "alum_run" ? "alum" : id === "lime_run" ? "lime" : null;
  return (
    <g>
      <Pipe d={d} size={5} tone="gold" />
      {line ? (
        <Convey
          medium={line}
          id={line + "01_pump_run"}
          alternate={line + "02_pump_run"}
          size={3}
          d={d}
        />
      ) : (
        <Convey medium="chlorine" direct id={id} size={3} d={d} />
      )}
    </g>
  );
}

function Chemical() {
  const paint = useMaterial();
  // The compact bank shares the exact tanks, drive feedback and level paths
  // with Chemical House. The two outlet coordinates are scaled with the bank.
  const alum =
    "M398 478.3 H405 Q415 478.3 415 468 V355 Q415 345 405 345 H315 Q305 345 305 335 V291";
  const lime =
    "M398 472 Q406 472 406 462 V363 Q406 353 396 353 H307 Q297 353 297 343 V291";
  const pre =
    "M511 442 H435 Q425 442 425 432 V347 Q425 337 415 337 H323 Q313 337 313 327 V291";
  const post = "M534 477H510Q500 477 500 487V512Q500 522 510 522H547";
  return (
    <g>
      <DosingFeed id="alum_run" d={alum} />
      <DosingFeed id="lime_run" d={lime} />
      <DosingFeed id="prechlorine_run" d={pre} />
      <g transform="translate(140 385) scale(.30)">
        <DosingBank compact />
      </g>
      <Joint x={398} y={472} size={5} angle={90} union />
      <Joint x={398} y={478.3} size={5} angle={90} union />
      <DosingLabel
        id="alum_run"
        x={202}
        y={498}
        name="ALUM DOSING"
        width={92}
      />
      <DosingLabel
        id="lime_run"
        x={344}
        y={498}
        name="LIME DOSING"
        width={92}
      />
      <g transform="translate(468 415) scale(.78)">
        <DosingLabel
          id="prechlorine_run"
          x={0}
          y={0}
          name="PRE CHLORINE"
          width={102}
        />
        <DosingLabel
          id="postchlorine_run"
          x={-6}
          y={55}
          name="POST CHLORINE"
          width={112}
        />
      </g>
      <g data-wtp-fitting="chlorine-header">
        <Pipe d={"M511 442H534" + post} size={6} />
        <Convey
          direct
          medium="chlorine"
          id="prechlorine_run"
          d="M534 442H511"
        />
        <Convey direct medium="chlorine" id="postchlorine_run" d={post} />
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
      <Pipe
        d="M575 389H544Q534 389 534 399V481Q534 491 544 491H575M534 442H575"
        size={6}
      />
      <Pipe
        d="M580 381V375Q580 369 586 369H646Q656 369 656 379V461Q656 471 646 471H586Q580 471 580 477V483M656 420H586Q580 420 580 426V434"
        size={5}
      />
      <Joint x={534} y={442} angle={-90} size={6} />
      <Joint x={534} y={477} angle={90} size={6} />
      <Joint x={656} y={420} angle={90} size={5} />
      {[389, 442, 491].map((y, i) => (
        <g key={y}>
          <Convey
            medium="chlorine"
            id={"chlorine_p" + slot(i + 1) + "_run"}
            d={`M575 ${y}H${i === 1 ? 534 : 544}`}
            size={3.5}
          />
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
      <ChlorineSupply />
      <Joint x={656} y={441} angle={-90} size={5} />
      <Joint x={670} y={441} angle={90} size={5} />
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
              <Part
                name="bottle"
                transform={`translate(${x + 2} ${y + 7}) scale(.635)`}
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
        <g stroke="#526572" strokeWidth=".6" pointerEvents="none">
          {[0, width - inset].map((side) => (
            <rect
              key={side}
              x={side}
              y="2"
              width={inset}
              height={floor - 2}
              fill={material(backwash ? "masonry" : "aluminium")}
            />
          ))}
          <rect
            x={inset}
            y={top - 4}
            width={width - 2 * inset}
            height="4"
            fill={material("steel")}
          />
          {backwash &&
            [26, width - 26].map((cx) => (
              <g key={cx} transform={`translate(${cx} 8)`}>
                <rect
                  x="-3"
                  width="6"
                  height="6"
                  fill={material("aluminium")}
                />
                <path d="M-6 0v-2l2-2h8l2 2v2Z" fill={material("steel")} />
              </g>
            ))}
        </g>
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

function SuctionWake({
  id,
  x,
  surface,
}: {
  id: string;
  x: number;
  surface: number | null;
}) {
  const run = useDrive(id);
  const level = useReading("cwr_level_pct");
  const meters = useReading("cwr_level_m");
  const valid =
    level.number !== null ||
    (level.r?.status === "UNMAPPED" && meters.number !== null);
  return run === "RUN" && valid && surface !== null && surface < 798 ? (
    <DrawIn x={x} y={798} scale={Math.min(0.78, (798 - surface) / 12)} />
  ) : null;
}
function Wash() {
  const running = [
    useDrive("wash_p01_run") === "RUN",
    useDrive("wash_p02_run") === "RUN",
  ];
  const delivering = running.some(Boolean);
  const supplyWet = (useReading("cwr_level_m").number ?? 0) > 0;
  const tankWet = (useReading("backwash_level_m").number ?? 0) > 0;
  const washing = useWashBeds().length > 0;
  const outlets = ["M1374 167V150Q1374 141 1383 141H1483", "M1483 167V141"];
  const washHeader = "M1483 141H1568Q1580 141 1580 129V65Q1580 53 1568 53H1547";
  const toFilter = "M1520 85V104Q1520 111 1513 111H1500";
  return (
    <g>
      <BlowerAirLine />
      <Pipe d={outlets.join("") + washHeader} size={5} />
      <Joint x={1483} y={141} size={5} />
      {/* Water occupies both legs of the tee. Only the contributing
          legs move, and the section after the tee is drawn once. */}
      {(delivering || tankWet) && (
        <g data-wash-line="discharge">
          {outlets.map((d, i) => (
            <WaterRoute
              key={d}
              d={d}
              moving={running[i]}
              size={3.5}
              evidence="header"
            />
          ))}
          <WaterRoute
            d={washHeader}
            moving={delivering}
            size={3.5}
            evidence="header"
          />
        </g>
      )}
      <Blower x={1067} y={18} index={2} />
      <Blower x={1067} y={141} index={1} />
      {[54, 193].map((y) => (
        <Part
          key={y}
          name="airValve"
          transform={`translate(1242 ${y}) scale(1.2)`}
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
      <Pipe d={toFilter} size={5} />
      {tankWet && (
        <WaterRoute
          d={toFilter}
          size={3.5}
          moving={washing}
          evidence="backwash"
        />
      )}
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
          {(delivering || supplyWet) && (
            <WaterRoute
              moving={running[i]}
              size={4}
              d={`M${x - 47} 222V181q0-8 8-8h12`}
            />
          )}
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

function Reservoir({ pump }: { pump?: string }) {
  const { state } = useContext(SceneData);
  const activeFilter = useActiveFilterColumn();
  const level = useLevelPercent("cwr_level_pct");
  const percent = useReading("cwr_level_pct");
  const depth = useReading("cwr_level_m");
  const freshLevel =
    percent.number !== null ||
    (percent.r?.status === "UNMAPPED" && depth.number !== null);
  const mainFlow = useReading("cwr_flow_m3h").number;
  const smallFlow = useReading("booster_flow_m3h").number;
  const mainPressure = useReading("cwr_pressure_bar").number;
  const smallPressure = useReading("booster_pressure_bar").number;
  const surfaceY = level === null ? null : 809 - (76 * level) / 100;
  const material = useMaterial();
  const suctionSteel = useId().replace(/[^a-z0-9]/gi, "") + "suction-steel";
  const headerSteel = `${suctionSteel}-header`;
  const returnSteel = `${suctionSteel}-return`;
  const headerY = 580;
  const mainHeader = `M607 ${headerY}H85`;
  const smallHeader = "M557 666V657Q557 646 568 646H817";
  const branches = [208, 292, 376, 460, 577, 685].map((x, i) => {
    const small = i >= 4;
    const unit = small ? "booster_p" + slot(i - 3) : "cwr_p" + slot(i + 1);
    const discharge = x - (small ? 20 : 25);
    const running =
      equipmentReading((unit + "_run") as WtpSignalId, state) === "RUN";
    const flow = small ? smallFlow : mainFlow;
    const position = valvePosition(state, unit);
    const moving =
      running &&
      flow !== null &&
      flow > 0 &&
      position !== "SHUT" &&
      position !== "TRIP";
    return { x, small, unit, discharge, running, moving };
  });
  // Only the common outlet is metered. Extend forward motion to the furthest
  // contributing tee, never upstream of it or back through a stopped pump.
  const mainStart = Math.max(
    branches[0].discharge,
    ...branches.filter((b) => !b.small && b.moving).map((b) => b.discharge),
  );
  const smallRoute = branches[4].moving ? smallHeader : "M665 646H817";
  const mainWet =
    (mainPressure ?? 0) > 0 ||
    (mainFlow !== null && mainFlow !== 0) ||
    branches.some((b) => !b.small && b.running);
  const smallWet =
    (smallPressure ?? 0) > 0 ||
    (smallFlow !== null && smallFlow !== 0) ||
    branches.some((b) => b.small && b.running);
  const postFeed =
    "M547 522H834Q844 522 844 532V660Q844 670 834 670H768Q758 670 758 680V687";
  const postOutlet = "M758 721Q758 731 748 731H709Q699 731 699 741V761";
  const returnPipe =
    "M968 428H932Q918 428 918 442V735Q918 747 906 747H694Q682 747 682 759V765";
  const returnEnd =
    freshLevel && surfaceY !== null ? Math.max(765, surfaceY) : 765;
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
      </defs>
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
        {activeFilter >= 0 && (
          <g data-cwr-inlet="filters">
            <WaterRoute
              moving
              evidence="filter"
              d={returnEnd > 765 ? returnPipe + "V" + returnEnd : returnPipe}
              size={9}
            />
            {returnEnd > 765 && returnEnd < 805 && (
              <SurfaceWake x={682} y={returnEnd} scale={0.63} />
            )}
          </g>
        )}
        <ReservoirUnion x={682} y={765} scale={1.12} />
        <ReservoirUnion x={918} y={444} scale={1.12} />
        <ReservoirUnion x={931} y={428} horizontal scale={1.05} />
        <ReservoirUnion x={918} y={735} scale={0.97} />
        <ReservoirUnion x={726} y={747} horizontal scale={1.06} />
      </g>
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
        {mainWet && <WaterRoute d={mainHeader} size={9.36} evidence="header" />}
        <Pipe
          d={`M${mainStart} ${headerY}H85`}
          id="cwr_flow_m3h"
          size={13}
          arrowFromEnd={8}
          embedded
        />
        <ReservoirUnion x={174} y={headerY} horizontal scale={0.82} />
        <ReservoirUnion x={453} y={headerY} horizontal />
        <ReservoirUnion x={501} y={headerY} horizontal scale={1.08} />
        <Part
          name="suctionValve"
          transform={`translate(165 ${headerY}) rotate(-90)`}
        />
        <Pipe d={`M370 ${headerY}V555`} size={6} />
        <PipeFitting x={370} y={headerY} />
        {[481, 538, 595].map((x) => (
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
      <Pipe d={smallHeader} size={7} />
      <g fill="none" aria-hidden="true" pointerEvents="none">
        <path d="M568 648.3H817" stroke="#525e68" strokeWidth="1.1" />
        <path d="M568 643.7H817" stroke="#edf3f6" strokeWidth=".9" />
        {smallWet && (
          <WaterRoute d={smallHeader} size={5.04} evidence="header" />
        )}
        <Pipe
          d={smallRoute}
          size={7}
          id="booster_flow_m3h"
          arrowFromEnd={20}
          embedded
        />
        <ReservoirUnion x={653} y={646} horizontal scale={0.65} />
        <Pipe d="M711 646v-16" size={4} />
        <Part name="transmitter" transform="translate(711 627) scale(.61)" />
      </g>
      <Joint x={711} y={646} angle={180} size={5} />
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
      {!pump && <Readout x={370} y={774} w={66} id="cwr_level_m" unit="m" />}
      <rect
        className="wtp-reading-panel"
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
        <Part name="transmitter" transform="translate(370 546)" />
      </Hit>
      <Readout x={416} y={548} w={56} id="cwr_pressure_bar" unit="bar" />
      <Readout dial x={481} y={548} w={46} id="cwr_ph" unit="pH" />
      <Readout dial x={538} y={548} w={46} id="cwr_chlorine_mgl" unit="mg/L" />
      <Readout dial x={595} y={548} w={46} id="cwr_turbidity_ntu" unit="NTU" />
      {branches.map(({ x, small, unit, discharge, running, moving }, i) => {
        if (pump && pump !== unit) return null;
        const y = small ? 685 : 677;
        const suction = x - (small ? 46 : 48);
        const inletY = y + 1;
        const riser = `M${discharge} ${y}V${small ? (i === 4 ? 666 : 646) : headerY + 3}`;
        return (
          <g key={x} data-wtp-fitting={unit} data-cwr-moving={moving}>
            {moving && (
              <SuctionWake id={unit + "_run"} x={suction} surface={surfaceY} />
            )}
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
            {(running || (level !== null && level > 0)) && (
              <WaterRoute
                moving={moving}
                speed={1.25}
                size={small ? 6.5 : 7.4}
                d={`M${suction} 798V${inletY + 9}q0-9 9-9H${discharge}`}
              />
            )}
            <Pipe d={riser} size={8} />
            {i === 5 && <Joint x={discharge} y={646} size={7} />}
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
              {(small ? smallWet : mainWet) && (
                <WaterRoute
                  d={riser}
                  size={small ? 5.04 : 5.8}
                  moving={moving}
                  speed={1.25}
                />
              )}
              {!small && mainWet && (
                <g transform={`translate(${discharge} ${headerY})`}>
                  <path
                    d="M-6.8-.4H6.8V3Q2.4 3 2.4 6H-2.4Q-2.4 3-6.8 3Z"
                    fill="#13bbe8"
                  />
                  <path
                    d="M-6 .8H6M-4 .8Q0 .8 0 5"
                    fill="none"
                    stroke="#56e1f8"
                    strokeWidth="2.4"
                    opacity=".72"
                  />
                </g>
              )}
              {!small ? (
                <Part name="branch" transform={`translate(${discharge} 614)`} />
              ) : (
                <g transform={`translate(${discharge} 647) scale(.69)`}>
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
                  <Part name="branch" />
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
              <Part
                name="suctionValve"
                transform={`translate(${suction} 710)`}
              />
              <path
                d={`M${suction + 10} 710h7`}
                stroke="#b68d36"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <path
                d={`M${suction + 11} 709.4h5`}
                stroke="#ffde76"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </g>
            <ValveIndicator
              unit={unit}
              x={discharge + (small ? 24 : 36)}
              y={small ? 720 : 628}
              width={43}
            />
            <Pump
              x={discharge + 24 * (small ? 0.91 : 0.93)}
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
              x={discharge + 24 * (small ? 0.91 : 0.93)}
              y={y + 25}
              className="wtp-engraved"
              textAnchor="middle"
              aria-hidden="true"
              pointerEvents="none"
            >
              {
                [
                  "P1 · 275 kW",
                  "P1 · 500 kW",
                  "P2 · 500 kW",
                  "P2 · 275 kW",
                  "P1 · 22 kW",
                  "P2 · 22 kW",
                ][i]
              }
            </text>
          </g>
        );
      })}
      <rect
        className="wtp-reading-panel"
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
      <Pipe d={postFeed} size={6} />
      <Convey medium="chlorine" direct id="postchlorine_run" d={postFeed} />
      <Pipe d={postOutlet} size={5} />
      <Convey
        medium="chlorine"
        direct
        id="postchlorine_run"
        d={postOutlet}
        size={3.5}
      />
      <Hit id="postchlorine_run" label="Post chlorine dosing">
        <Part name="postTank" transform="translate(758 708)" />
        <text x="784" y="712" className="wtp-engraved">
          Post chlorine
        </text>
      </Hit>
    </g>
  );
}
function Sludge() {
  return (
    <g transform="translate(955 622) scale(.66)">
      <SludgeDetail compact />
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
        <path d="M625 503h188" strokeWidth="5" opacity=".32" />
      </g>
    </g>
  );
}

const views: Record<WtpZone, string> = {
  inlet: "0 0 420 377",
  clf: "0 -4 996 396",
  chemical: "0 0 885 535",
  filter: "0 0 982 446",
  blower: "1040 -10 566 274",
  cwr: "36 493 948 343",
  sludge: "0 0 1000 495",
};
const equipmentViews: Record<string, string> = {
  cwr_p01: "138 572 125 238",
  cwr_p02: "222 572 125 238",
  cwr_p03: "306 572 125 238",
  cwr_p04: "390 572 125 238",
  booster_p01: "511 632 127 178",
  booster_p02: "622 632 112 178",
  flash: "566 209 184 150",
  aeration: "30 176 394 210",
  blower01: "1051 140 232 117",
  blower02: "1051 6 232 118",
  wash: "1310 119 273 139",
  backwash: "1324 5 241 112",
  chlorine: "0 320 885 215",
  sludge: "2 4 576 244",
  recirc: "4 264 404 228",
  drying: "598 6 397 290",
};

function ClarifierInstruments() {
  const { state } = useContext(SceneData);
  const columns = ["01", "02", "03"];
  const rows = [
    "level_pct",
    "agitator01_run",
    "agitator02_run",
    "agitator03_run",
    "agitator04_run",
  ]
    .map((suffix, i) => ({
      label: i ? "Agitator " + i : "Level",
      ids: columns.map((n) => ("clf" + n + "_" + suffix) as WtpSignalId),
    }))
    .filter((row) =>
      row.ids.some(
        (id) => state?.signals[id] && state.signals[id].status !== "UNMAPPED",
      ),
    );
  if (!rows.length) return null;
  return (
    <g
      transform="translate(24 22)"
      data-clf-instruments=""
      fontSize="12"
      fontWeight="700"
      fill="#123557"
    >
      <rect
        className="wtp-reading-panel"
        width="330"
        height={32 + rows.length * 24}
        rx="8"
        fill="#f8fbff"
        stroke="#b8cfe2"
      />
      {columns.map((n, i) => (
        <text key={n} x={121 + i * 81} y="18" textAnchor="middle">
          CLF {n}
        </text>
      ))}
      {rows.map(({ label, ids }, i) => (
        <g key={label} transform={`translate(0 ${39 + i * 24})`}>
          <text x="10" y="4">
            {label}
          </text>
          {ids.map((id, j) => {
            const value =
              state?.signals[id]?.status === "UNMAPPED"
                ? "—"
                : equipmentReading(id, state);
            return (
              <Hit key={id} id={id}>
                <rect
                  x={83 + j * 81}
                  y="-10"
                  width="76"
                  height="20"
                  rx="4"
                  fill={
                    value === "RUN"
                      ? "#007457"
                      : value === "TRIP"
                        ? "#b42318"
                        : "#173854"
                  }
                />
                <text
                  x={121 + j * 81}
                  y="4"
                  fontSize={value.length > 8 ? 9 : 12}
                  fill="white"
                  textAnchor="middle"
                >
                  {value}
                </text>
              </Hit>
            );
          })}
        </g>
      ))}
    </g>
  );
}

export const WtpScene = memo(function WtpScene({
  section: requestedSection,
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
  // Direct equipment links and clicks in the overview use the same artwork
  // and coordinate system as the corresponding section.
  const section =
    requestedSection ??
    (focus
      ? Object.hasOwn(views, focus)
        ? (focus as WtpZone)
        : signalZone(focus as WtpSignalId)
      : undefined);
  let view = section ? views[section] : "8 0 1656 831";
  const bed = Number(focus?.match(/^filter(\d{2})_/)?.[1]);
  const bedView = section === "filter" && bed >= 1 && bed <= 16;
  const clarifier =
    section === "clf" ? Number(focus?.match(/^clf0([1-3])_/)?.[1]) : 0;
  const clarifierX = [467, 656, 845];
  let focusPrefix: string | undefined;
  if (focus && focus !== section) {
    const equipment = focus.match(/^(?:cwr|booster)_p\d+|^[a-z]+\d*/)?.[0];
    if (
      equipment &&
      Object.hasOwn(equipmentViews, equipment) &&
      signalZone(focus as WtpSignalId) === section
    ) {
      view = equipmentViews[equipment];
      focusPrefix = equipment;
    }
    if (bedView)
      view = 4 + ((bed - 1) % 8) * 119 + " " + (bed > 8 ? 202 : 0) + " 124 244";
    if (clarifier) {
      focusPrefix = equipment;
      view = clarifierX[clarifier - 1] - 92 + " 0 184 211";
    }
    if (section === "chemical") {
      const tank = focus.match(/^(alum|lime)(0[12])/);
      if (tank) {
        focusPrefix = tank[0];
        view =
          [104, 304, 579, 779][
            (tank[1] === "lime" ? 2 : 0) + Number(tank[2]) - 1
          ] -
          98 +
          (tank[1] === "lime" ? " 10 196 291" : " 10 196 312");
      } else if (focus.includes("chlorine")) {
        view = equipmentViews.chlorine;
        focusPrefix = "chlorine";
      }
    }
    if (section === "blower" && focus.startsWith("cwr_")) {
      view = equipmentViews.wash;
      focusPrefix = "wash";
    }
  }
  // SVG's default "meet" scaling may reveal adjacent machines in the
  // letterbox area. Limit the selected viewport on wide and tall screens.
  const [left, top, width, height] = view.split(" ").map(Number);
  const crop = focusPrefix && prefix + "equipment-window";
  return (
    <SceneData.Provider
      value={{ state, select: onSelect, prefix, focusPrefix }}
    >
      <svg
        viewBox={view}
        data-testid="wtp-scene"
        role="group"
        aria-label="Gandhisagar water treatment process"
        className="wtp-scene"
      >
        <MaterialDefs prefix={prefix} />
        {crop && (
          <clipPath id={crop}>
            <rect x={left} y={top} width={width} height={height} />
          </clipPath>
        )}
        <g clipPath={crop ? "url(#" + crop + ")" : undefined}>
          {bedView ? (
            <Bed index={bed} />
          ) : clarifier ? (
            <>
              <Clarifier
                detailed
                isolated
                x={clarifierX[clarifier - 1]}
                index={clarifier}
              />
              <ClarifierFeeds />
              <ClarifierManifold />
            </>
          ) : section === "inlet" ? (
            <Inlet />
          ) : section === "filter" ? (
            <FilterSection />
          ) : section === "chemical" ? (
            <ChemicalHouse />
          ) : section === "blower" ? (
            <Wash />
          ) : section === "cwr" ? (
            <>
              <Reservoir pump={focusPrefix} />
              <Strip x={908} y={510} w={120} text="FROM FILTERS" kind="blue" />
            </>
          ) : section === "sludge" ? (
            <SludgeDetail />
          ) : (
            <>
              {!section && <GroundShadows prefix={prefix} />}
              {section === "clf" ? <Inlet fountainOnly /> : <Inlet />}
              <Mixer />
              {[530, 720, 909].map((x) => (
                <g key={x}>
                  <Pipe d={`M${x} 54h49`} size={8} />
                  <path d={`M${x + 49} 49l10 5-10 5Z`} fill="#1377ca" />
                </g>
              ))}
              {[551, 741, 934].map((x) => (
                <PipeFitting key={x} x={x} y={54} handwheel />
              ))}
              {clarifierX.map((x, i) => (
                <Clarifier detailed key={x} x={x} index={i + 1} />
              ))}
              <ClarifierFeeds />
              <ClarifierManifold />
              {section === "clf" &&
                [554, 744, 935].map((x) => (
                  <text
                    key={x}
                    textAnchor="middle"
                    x={x}
                    y={14}
                    className="wtp-engraved"
                    style={{ fontSize: 9 }}
                  >
                    SLUDGE SUMP
                  </text>
                ))}
              {section === "clf" ? (
                <>
                  {!focus && <ClarifierInstruments />}
                  {focus?.startsWith("cl3_") &&
                    state?.signals.cl3_actuator_open &&
                    state.signals.cl3_actuator_open.status !== "UNMAPPED" && (
                      <g transform="translate(37 184)">
                        <Strip x={38} y={0} w={74} text="PLC CL3" />
                        <ValveIndicator unit="cl3" x={105} y={0} width={55} />
                      </g>
                    )}
                  <Strip
                    x={921}
                    y={174}
                    w={106}
                    text="TO FILTER BED"
                    kind="blue"
                  />
                  <Strip x={82} y={377} w={100} text="FROM INTAKE" />
                  {(["alum_run", "lime_run", "prechlorine_run"] as const).map(
                    (id, i) => (
                      <g key={id}>
                        <DosingFeed
                          id={id}
                          d={"M" + (329 + i * 95) + " 332V291"}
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
                  {/* Waste drops pass behind the clear-water header and bed labels. */}
                  <Sludge />
                  <FilterBank />
                  <Joint x={973} y={292} size={12} angle={90} union />
                  <Joint x={967} y={428} size={13} angle={90} union />
                </>
              )}
            </>
          )}
        </g>
      </svg>
    </SceneData.Provider>
  );
});
