// A steady frame clock. Timers in a worker keep their pace when the call tab is
// in the background (page timers slow to once a second there).
let t = 0;
onmessage = (e) => {
  clearInterval(t);
  if (e.data > 0) t = setInterval(() => postMessage(0), 1000 / e.data);
};
