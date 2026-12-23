import {
  CWR_FEEDERS,
  CWR_PUMPS,
  CWR_METER_FIELDS,
  WTP_FILTER_VALVES,
} from '@dbl-scada/contracts';
import type { ProcessSource } from './ProcessRecords.js';

export type ReportSection<Id extends string> = {
  id: string;
  label: string;
  title: string;
  columns: { id: Id; label: string; unit: string }[];
};

function equipmentLabel(label: string) {
  return label
    .replace(/^CWR pump 0([1-4])/, (_, n) => {
      const pump = CWR_PUMPS[Number(n) - 1];
      return pump.kw + ' kW P' + pump.number;
    })
    .replace(/^Booster pump 0([12])/, '22 kW P$1')
    .replace(/ pump 0(\d)/, ' P$1')
    .replace(' actuator ', ' ')
    .replace(' (%)', '');
}

function bedLabel(id: string) {
  return 'Bed ' + id.slice(6, 8);
}

// Only raw signal sheets belong here. Pump hours use the separate history query.
export function reportSections<Id extends string>(
  source: ProcessSource<Id>,
): ReportSection<Id>[] {
  const sections: ReportSection<Id>[] = [];
  const remaining = new Set(source.signals);
  function take(
    id: string,
    label: string,
    title: string,
    selection: RegExp | string[],
    heading: (id: Id) => string = (key) => equipmentLabel(source.label(key)),
  ) {
    const ids = [...remaining].filter((key) =>
      Array.isArray(selection) ? selection.includes(key) : selection.test(key),
    );
    if (!ids.length) return;
    if (Array.isArray(selection)) {
      ids.sort((a, b) => selection.indexOf(a) - selection.indexOf(b));
    }
    sections.push({
      id,
      label,
      title,
      columns: ids.map((key) => ({
        id: key,
        label: heading(key),
        unit: source.unit(key),
      })),
    });
    for (const key of ids) remaining.delete(key);
  }

  const wtp = source.api === 'wtp';
  if (wtp) {
    take('flow', 'Flow', 'Flow & water quality', [
      'inlet_flow_m3h',
      'inlet_totalizer_m3',
      'aeration_ph',
      'aeration_turbidity_ntu',
      'cwr_flow_m3h',
      'cwr_totalizer_m3',
      'booster_flow_m3h',
      'booster_totalizer_m3',
      'cwr_chlorine_mgl',
      'cwr_ph',
      'cwr_turbidity_ntu',
    ]);
  } else {
    take(
      'flow',
      'Flow',
      'Flow, level & pressure',
      /^(flow_|totalizer_|header|well_level_|level_)/,
    );
  }

  const feeders = source.api.startsWith('ips/')
    ? ['pump1', 'pump2', 'pump3', 'pump4', 'pump5']
    : CWR_FEEDERS;
  for (const feeder of feeders) {
    const pump = feeder.startsWith('pump');
    const n = feeder.slice(-1);
    const label = (pump ? 'Pump ' : 'Incoming ') + n;
    if (wtp) {
      // The local MFM sheets start at frequency and end with phase currents.
      take(
        feeder,
        label,
        label +
          (pump ? ' · ' + CWR_PUMPS[Number(n) - 1].kw + ' kW' : '') +
          ' · CWR MFM',
        CWR_METER_FIELDS.map(
          (field) => 'cwr_mfm_' + feeder + '_' + field,
        ).reverse(),
        (key) => source.label(key).split(' / ').at(-1)!,
      );
    } else {
      const prefix = 'p0' + n;
      take(
        feeder,
        label,
        label,
        [
          ...(pump
            ? [
                prefix + '_run',
                prefix + '_trip',
                'pt0' + n + '_bar',
                prefix + '_flow_m3h',
              ]
            : []),
          feeder + '_voltage_v',
          feeder + '_current_a',
          feeder + '_pf',
        ],
        (key) =>
          key.endsWith('_run')
            ? 'Run status'
            : source.label(key).replace(/^(Incomer \d|Pump \d+) /, ''),
      );
    }
  }
  if (wtp) {
    const tanks = ['alum01', 'alum02', 'lime01', 'lime02'];
    take(
      'chemical',
      'Chemical Tank',
      'Chemical tank levels & pump status',
      ['level_m', 'pump_run', 'mixer_run'].flatMap((field) =>
        tanks.map((tank) => tank + '_' + field),
      ),
    );
    take(
      'cwr',
      'CWR LT & PT',
      'Clear water level & pressure',
      /^(cwr|booster)_(level_|.*pressure_)/,
    );
    const pumps = /^(cwr|booster|chlorine|sludge|drying|recirc)_p\d+/;
    const pumpIds = source.signals.filter((id) => pumps.test(id));
    take(
      'pump-status',
      'Pump Status',
      'Pump status',
      pumpIds.filter((id) => id.endsWith('_run')),
    );
    take(
      'pump-trips',
      'Pump Trips',
      'Pump trips',
      pumpIds.filter(
        (id) => id.endsWith('_trip') && !id.includes('_actuator_'),
      ),
    );
    take(
      'filter-level',
      'Filter Bed',
      'Filter bed inlet levels',
      /^filter\d+_inlet_level_m$/,
      bedLabel,
    );
    take(
      'filter-flow',
      'Filter Flow',
      'Filter bed flow rates',
      /^filter\d+_flow_m3h$/,
      bedLabel,
    );
    take(
      'chemical-trips',
      'Chemical Trips',
      'Chemical pump & mixer trips',
      /^(alum|lime)\d+_.*trip$/,
    );
    take(
      'dosing',
      'Dosing',
      'Chemical dosing & tank percentages',
      /^(alum|lime|prechlorine|postchlorine)/,
    );
    take(
      'temperature',
      'Motor Temp',
      'CWR motor temperatures',
      /^cwr_temp_/,
      (key) =>
        source
          .label(key)
          .replace(/^CWR Pump (\d) \/ (\d+ kW) \/ /, '$2 P$1 ')
          .replace('Non-drive end', 'NDE')
          .replace('Drive end', 'DE'),
    );
    take(
      'backwash',
      'Backwash',
      'Filter bed backwash paths',
      /_backwash_path$/,
      bedLabel,
    );
    take(
      'blower',
      'Blower & Wash',
      'Blowers & wash water',
      /^(blower|wash|backwash)/,
    );
    take(
      'sludge',
      'Sludge',
      'Sludge & recirculation levels',
      /^(sludge|recirc|drying)/,
    );
    take(
      'clf-valves',
      'CLF Valves',
      'CLF & CL3 actuator status',
      /^(clf\d+|cl3)_actuator_/,
    );
    take(
      'cwr-valves',
      'CWR Valves',
      'CWR & booster valve positions',
      /_actuator_(open|closed)$/,
    );
    take(
      'cwr-moving',
      'Valve Motion',
      'CWR & booster valve motion',
      /_actuator_(opening|closing)$/,
    );
    take(
      'cwr-trips',
      'Valve Trips',
      'CWR & booster valve trips',
      /_actuator_trip$/,
    );
    take(
      'agitators',
      'Agitators',
      'Clarifier agitator status',
      /_agitator\d+_run$/,
    );
    take(
      'agitator-trips',
      'Agitator Trips',
      'Clarifier agitator trips',
      /_agitator\d+_trip$/,
    );
    take('clf', 'CLF & Mixer', 'Clarifiers & flash mixer', /^(clf|flash)/);
    for (const valve of WTP_FILTER_VALVES) {
      const name = valve.toUpperCase();
      take(
        valve,
        name,
        name + ' open status',
        new RegExp('^filter[0-9]+_' + valve),
        bedLabel,
      );
    }
    take(
      'filter-level-pct',
      'Bed Inlet %',
      'Filter bed inlet percentages',
      /^filter\d+_inlet_level_pct$/,
      bedLabel,
    );
    take(
      'filter-outlet',
      'Bed Outlet',
      'Filter bed outlet levels',
      /^filter\d+_outlet_level_m$/,
      bedLabel,
    );
    take(
      'filter-outlet-pct',
      'Bed Outlet %',
      'Filter bed outlet percentages',
      /^filter\d+_outlet_level_pct$/,
      bedLabel,
    );
    take('inlet-pumps', 'Inlet Pumps', 'Inlet pump readings', /^inlet_p\d+_/);
    take('inlet', 'Inlet', 'Inlet & aeration', /^(inlet|aeration|clarified)/);
  }
  take('other', 'Other', 'Other readings', /.*/);
  return sections;
}
