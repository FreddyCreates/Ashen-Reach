// Opt-in recorder for one uninterrupted N-04 descent. No timers or network requests.
export function freightPlaytest() {
  let tracking = false, previous, intervals = [], approach = null, canceledPointers = 0;
  const controls = new Map(), pointerTypes = new Set();
  const reset = () => { tracking = false; previous = undefined; intervals = []; };
  return {
    start() {
      reset();
      approach = null;
      tracking = true;
    },
    cancel: reset,
    frame(now, active) {
      if (!tracking) return;
      if (!active || intervals.length >= 60000) { reset(); return; }
      if (previous !== undefined) intervals.push(now - previous);
      previous = now;
    },
    landed() {
      if (tracking && intervals.length) {
        intervals.sort((a,b) => a-b);
        const percentile = p => Number(intervals[Math.ceil(intervals.length*p)-1].toFixed(1));
        approach = {samples: intervals.length, p50Ms: percentile(.5),
          p95Ms: percentile(.95), p99Ms: percentile(.99)};
      }
      reset();
    },
    control(label, width, height, reachable, pointerType) {
      if (!label || !Number.isFinite(width) || !Number.isFinite(height)) return;
      if (pointerType) pointerTypes.add(pointerType);
      const previous = controls.get(label);
      controls.set(label, {
        label,
        width: Number(width.toFixed(1)),
        height: Number(height.toFixed(1)),
        reachable: Boolean(reachable) && (previous?.reachable ?? true)
      });
    },
    pointerCanceled() { canceledPointers++; },
    get approach() { return approach; },
    get controlAudit() {
      const items = [...controls.values()];
      return {
        samples: items.length,
        pointerTypes: [...pointerTypes].sort(),
        minimumWidth: items.length ? Math.min(...items.map(item => item.width)) : null,
        minimumHeight: items.length ? Math.min(...items.map(item => item.height)) : null,
        below44px: items.filter(item => item.width < 44 || item.height < 44).map(item => item.label),
        unreachable: items.filter(item => !item.reachable).map(item => item.label),
        canceledPointers,
        controls: items
      };
    }
  };
}

export function downloadFreightReport(report) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ashen-reach-freight-playtest.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
