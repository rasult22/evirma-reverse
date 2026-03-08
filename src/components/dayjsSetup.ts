/**
 * Day.js Setup & Plugin Registration
 * ===================================
 * Deobfuscated from D59klTH8.js — Day.js section.
 *
 * The original extension initializes Day.js with:
 *   - Russian locale (set as default via wC())
 *   - customParseFormat plugin
 *   - minMax plugin (dayjs.max / dayjs.min)
 *   - weekOfYear plugin (.week())
 *   - isBetween plugin (.isBetween())
 *   - isSameOrBefore plugin (.isSameOrBefore())
 *   - advancedFormat plugin (e.g., "Do", "dddd")
 *   - utc plugin (.utc())
 *
 * Original export mapping (from D59klTH8.js):
 *   x  -> dayjs core
 *   D  -> customParseFormat plugin
 *   N  -> minMax plugin
 *   I  -> weekOfYear plugin
 *   U  -> isBetween plugin
 *   V  -> isSameOrBefore plugin
 *   T  -> advancedFormat plugin
 *   P  -> utc plugin
 */

import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import minMax from 'dayjs/plugin/minMax';
import weekOfYear from 'dayjs/plugin/weekOfYear';
import isBetween from 'dayjs/plugin/isBetween';
import isSameOrBefore from 'dayjs/plugin/isSameOrBefore';
import advancedFormat from 'dayjs/plugin/advancedFormat';
import utc from 'dayjs/plugin/utc';
import 'dayjs/locale/ru';

// Register all plugins
dayjs.extend(customParseFormat);
dayjs.extend(minMax);
dayjs.extend(weekOfYear);
dayjs.extend(isBetween);
dayjs.extend(isSameOrBefore);
dayjs.extend(advancedFormat);
dayjs.extend(utc);

// Set Russian locale as default (matches original wC() call)
dayjs.locale('ru');

export default dayjs;
export {
  customParseFormat,
  minMax,
  weekOfYear,
  isBetween,
  isSameOrBefore,
  advancedFormat,
  utc,
};
