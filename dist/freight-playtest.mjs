// Opt-in recorder for one uninterrupted N-04 descent. No timers or network requests.
export function freightPlaytest() {
  let tracking = false, previous, intervals = [], approach = null;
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
    get approach() { return approach; }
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
