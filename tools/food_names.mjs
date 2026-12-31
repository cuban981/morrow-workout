// Prints the food names the model should know. See food_model.py.
import { DISHES } from '../src/data/dishes.js';
console.log(JSON.stringify(DISHES.map(({ id, name, also }) => ({ id, name, also }))));
