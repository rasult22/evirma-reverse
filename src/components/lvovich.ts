/**
 * Lvovich — Russian Name Declension Library
 * ==========================================
 * Deobfuscated from D59klTH8.js (export key: G, internal: xz).
 *
 * Provides Russian language utilities for:
 *   - incline(name)            — decline a full name
 *   - inclineFirstname(name)   — decline a first name
 *   - inclineLastname(name)    — decline a last name
 *   - inclineMiddlename(name)  — decline a patronymic
 *   - getGender(name)          — detect gender from full name
 *   - getFirstnameGender(name) — detect gender from first name
 *   - getLastnameGender(name)  — detect gender from last name
 *   - getMiddlenameGender(name)— detect gender from patronymic
 *   - cityIn(city)             — prepositional form ("в Москве")
 *   - cityFrom(city)           — ablative form ("из Москвы")
 *   - cityTo(city)             — dative form ("в Москву")
 *
 * Used in the extension for displaying user names (e.g., seller names,
 * employee names) in grammatically correct Russian cases.
 */

// @ts-expect-error — lvovich has no @types package
export {
  incline,
  inclineFirstname,
  inclineLastname,
  inclineMiddlename,
  getGender,
  getFirstnameGender,
  getLastnameGender,
  getMiddlenameGender,
  cityIn,
  cityFrom,
  cityTo,
} from 'lvovich';
