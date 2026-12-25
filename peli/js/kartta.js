// Real map around the museum in game metres (x, z), y up. The house is at 0,0; origin, axes and source are described in data/kartta.json.
export const K = await fetch(new URL('../data/kartta.json', import.meta.url)).then(r => r.json());
