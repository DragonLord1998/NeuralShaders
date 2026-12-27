// Sweat, water, blood and cold over time: needs no browser. npm test runs it first.
import { SkinState } from '../src/body_state.js';

let ok = true;
const check = (good, text) => {
  ok &&= !!good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
};
const pass = (state, seconds) => {
  for (let t = 0; t < seconds; t += 0.05) state.step(0.05);
};

const work = new SkinState(2, [1, 0]);
work.heat = 1;
const half = { blood: 0, sweat: 0 }, // seconds until half of what it comes to
  end = { blood: 0.9, sweat: 1 };
for (let t = 0; t < 180; t += 0.05) {
  work.step(0.05);
  for (const k in half) if (!half[k] && work[k][0] > end[k] / 2) half[k] = t;
}
check(
  half.blood > 2 && half.blood < 15 && half.sweat > 2 * half.blood && half.sweat < 60,
  `hard work: half flushed after ${half.blood.toFixed(0)} s, half in sweat after ${half.sweat.toFixed(0)} s`,
);
check(
  work.sweat[0] > 0.9 && work.sweat[0] <= 1 && work.sweat[1] < 0.6 * work.sweat[0],
  `after 3 minutes sweat is ${work.sweat[0].toFixed(2)} where it comes easily, ${work.sweat[1].toFixed(2)} elsewhere`,
);
work.heat = 0;
pass(work, 300);
check(work.sweat[0] === 0 && Math.abs(work.blood[0]) < 0.01, 'and all of it is gone after 5 minutes of rest');

const [still, windy] = [0, 1].map((wind) => {
  const s = new SkinState();
  s.wind = wind;
  s.pour(1);
  pass(s, 60);
  return s.wet[0];
});
check(windy < still && still < 1 && windy > 0, `a wet body dries: ${still.toFixed(2)} left after a minute, ${windy.toFixed(2)} in the wind`);

const thumb = new SkinState();
thumb.press(1);
thumb.step(0.01);
const pressed = thumb.blood[0];
pass(thumb, 2.5);
check(
  pressed < -0.9 && thumb.blood[0] > -0.1,
  `pressed skin is pale (${pressed.toFixed(2)}) and fills again (${thumb.blood[0].toFixed(2)} after 2.5 s)`,
);

const cold = new SkinState();
cold.chill = 1;
pass(cold, 30);
check(cold.cold[0] > 0.95 && cold.blood[0] < -0.4, `cold: goosebumps ${cold.cold[0].toFixed(2)}, blood ${cold.blood[0].toFixed(2)}`);
process.exit(ok ? 0 : 1);
