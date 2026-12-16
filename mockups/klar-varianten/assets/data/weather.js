// All values are examples. Location is a display label, not a weather integration.
import { today, shift } from '../dates.js';
export const getWeather = () => ({ temperature: 5, feelsLike: 3, condition: 'Leicht bewölkt', high: 7, low: 2, rain: 65, sunset: '16:12',
  forecast: [ ['Jetzt', 5, 10, 'cloudSun'], ['12 Uhr', 7, 20, 'cloudSun'], ['14 Uhr', 6, 65, 'rain'], ['16 Uhr', 4, 45, 'rain'], ['18 Uhr', 3, 15, 'cloud'], ['20 Uhr', 2, 10, 'moon'] ].map(([time, temperature, rain, icon]) => ({ time, temperature, rain, icon })),
  daily: [ [7, 2, 65, 'rain'], [6, 1, 20, 'cloudSun'], [5, 0, 10, 'sun'], [4, -1, 15, 'cloudSun'], [6, 2, 70, 'rain'], [8, 3, 80, 'rain'], [7, 2, 35, 'cloud'], [5, 1, 15, 'cloudSun'], [4, -2, 5, 'sun'], [3, -1, 25, 'cloud'] ].map(([high, low, rain, icon], i) => ({ date: shift(today(), i), high, low, rain, icon })) });
