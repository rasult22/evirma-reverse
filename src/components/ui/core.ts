/**
 * Core UI components for the EVIRMA 2 extension.
 * Deobfuscated from C3-_7kNr.js
 *
 * Contains: StorageError, ChromeStorage, Session/ClientId management,
 * Flex layout, Icon system, Logo, Spinner, Button, AlertMessage, and Analytics.
 */

import React from 'react';
import classNames from 'classnames'; // mapped from ./D59klTH8.js `f`
import { appConfig } from '../../shared/utils/constants'; // mapped from ./BKLOnF_E.js `g`
import {
  StorageType,
  getStorageArea,
  chromeStorageConstants,
  isExpired,
} from '../../shared/storage/chromeStorage'; // mapped from ./vmEs6V5t.js

// ---------------------------------------------------------------------------
// Storage Errors
// ---------------------------------------------------------------------------

export class StorageError extends Error {
  constructor(cause?: { message?: string }) {
    super();
    this.name = 'StorageError';
    this.message = cause?.message || 'Ошибка хранилища';
    this.cause = cause;
    Object.setPrototypeOf(this, StorageError.prototype);
  }
}

function isErrorLike(value: unknown): value is { message: string } {
  return value !== null && typeof value === 'object' && 'message' in value && typeof (value as any).message === 'string';
}

export class StorageContextLostError extends StorageError {
  constructor(...args: ConstructorParameters<typeof StorageError>) {
    super(...args);
    this.name = 'StorageContextLostError';
    this.message = 'Context was lost';
    Object.setPrototypeOf(this, StorageContextLostError.prototype);
  }
}

function isContextInvalidated(error: unknown): boolean {
  return isErrorLike(error) && error.message.includes('Extension context invalidated.');
}

// ---------------------------------------------------------------------------
// Expiry helpers
// ---------------------------------------------------------------------------

const RELATIVE_EXPIRY_REGEX = /^\+(\d+)([smhd])$/i;

export function isRelativeExpiry(value: unknown): value is string {
  return typeof value === 'string' && !!value.match(RELATIVE_EXPIRY_REGEX);
}

export function parseRelativeExpiry(value: string): Date {
  const match = value.match(RELATIVE_EXPIRY_REGEX);
  if (!match) throw new Error('Wrong expiredAt format');

  const date = new Date();
  const amount = parseFloat(match[1]);

  switch (match[2]) {
    case 's':
      date.setSeconds(date.getSeconds() + amount);
      break;
    case 'm':
      date.setMinutes(date.getMinutes() + amount);
      break;
    case 'h':
      date.setHours(date.getHours() + amount);
      break;
    case 'd':
      date.setDate(date.getDate() + amount);
      break;
  }
  return date;
}

type ExpiryInput = string | Date | (() => Date | string) | undefined;

function resolveExpiry(input: ExpiryInput): Date | undefined {
  if (!input) return undefined;
  if (typeof input === 'function') return resolveExpiry(input());
  if (isRelativeExpiry(input)) return parseRelativeExpiry(input);
  return input as Date;
}

const identity = <T>(value: T): T => value;

// ---------------------------------------------------------------------------
// Chrome Storage Wrapper
// ---------------------------------------------------------------------------

interface StorageOptions<T> {
  keyPrefix?: string;
  serialize?: (data: T) => Promise<any> | any;
  deserialize?: (raw: any) => Promise<T> | T;
  type?: StorageType;
  expiredAt?: ExpiryInput;
  unwrapErrors?: boolean;
  suppressSplitIncognito?: boolean;
}

interface StorageEntry<T> {
  data: T;
  expiredAt?: string;
}

interface StorageGetOptions {
  key: string;
  expiredAt?: ExpiryInput;
}

interface StorageSetOptions<T> {
  key: string;
  value: T;
  expiredAt?: ExpiryInput;
}

interface StorageChangeEvent<T> {
  key: string;
  value: T | undefined;
}

export function createChromeStorage<T = any>({
  keyPrefix,
  serialize = identity,
  deserialize = identity,
  type = StorageType.Local,
  expiredAt: defaultExpiredAt,
  unwrapErrors,
  suppressSplitIncognito,
}: StorageOptions<T>) {
  const buildKey = (key: string): string => {
    let fullKey = key;
    if (keyPrefix) {
      fullKey = `${keyPrefix}/${fullKey}`;
    }
    if (chrome.extension.inIncognitoContext && !suppressSplitIncognito) {
      fullKey = `${chromeStorageConstants.incognitoPrefix}/${fullKey}`;
    }
    return fullKey;
  };

  const wrapErrors =
    (fn: (...args: any[]) => Promise<any>) =>
    async (...args: any[]) => {
      try {
        return await fn(...args);
      } catch (error) {
        if (unwrapErrors) throw error;
        if (isContextInvalidated(error)) throw new StorageContextLostError(error as any);
        throw new StorageError(error as any);
      }
    };

  const get = async ({ key, expiredAt }: StorageGetOptions): Promise<T | undefined> => {
    const storage = getStorageArea(type);
    const fullKey = buildKey(key);
    const result = (await storage.get(fullKey))[fullKey] as StorageEntry<T> | undefined;

    if (!result) return undefined;
    if (result.expiredAt && isExpired(new Date(result.expiredAt))) return undefined;

    if (expiredAt) {
      result.expiredAt = resolveExpiry(expiredAt)?.toJSON();
      await storage.set({ [fullKey]: result });
    }

    return await deserialize(result.data);
  };

  const set = async ({ key, value, expiredAt }: StorageSetOptions<T>): Promise<void> => {
    const storage = getStorageArea(type);
    const fullKey = buildKey(key);
    try {
      const entry: StorageEntry<any> = {
        data: await serialize(value),
        expiredAt: resolveExpiry(expiredAt || defaultExpiredAt)?.toJSON(),
      };
      await storage.set({ [fullKey]: entry });
    } catch (error) {
      if (unwrapErrors || isContextInvalidated(error)) throw error;
      throw new Error(`Can't set [${fullKey}] value in ${type} storage`, { cause: error });
    }
  };

  const remove = async (key: string): Promise<void> => {
    const storage = getStorageArea(type);
    const fullKey = buildKey(key);
    await storage.remove(fullKey);
  };

  const listenerMap = new Map<Function, Function>();

  const addListener = (callback: (event: StorageChangeEvent<T> | undefined) => void): void => {
    const storage = getStorageArea(type);
    const prefix = buildKey('');

    if (!listenerMap.get(callback)) {
      const handler = async (changes: Record<string, chrome.storage.StorageChange>) => {
        const changedKey = Object.keys(changes).find((k) => k.startsWith(prefix));
        if (!changedKey) return;

        const newValue = changes[changedKey].newValue;
        callback(
          newValue
            ? {
                key: changedKey.startsWith(prefix) ? changedKey.slice(prefix.length) : changedKey,
                value: await deserialize(newValue.data),
              }
            : undefined
        );
      };
      storage.onChanged.addListener(handler as any);
      listenerMap.set(callback, handler);
    }
  };

  const removeListener = (callback: Function): void => {
    const storage = getStorageArea(type);
    const handler = listenerMap.get(callback);
    if (handler) {
      storage.onChanged.removeListener(handler as any);
    }
  };

  return {
    set: wrapErrors(set),
    get: wrapErrors(get),
    remove: wrapErrors(remove),
    addListener,
    removeListener,
  };
}

// ---------------------------------------------------------------------------
// Session ID & Client ID
// ---------------------------------------------------------------------------

const SESSION_TIMEOUT_MINUTES = 30;

const commonStorage = createChromeStorage({
  keyPrefix: 'common',
  type: StorageType.Local,
});

const SESSION_KEY = 'session-id';

interface SessionData {
  id: string;
  created: number;
}

let cachedSession: SessionData | undefined;

export async function getSessionId(): Promise<string> {
  const now = Date.now();

  if (cachedSession === undefined) {
    cachedSession = await commonStorage.get({ key: SESSION_KEY });
  }

  if (cachedSession !== undefined) {
    if ((now - cachedSession.created) / 60000 > SESSION_TIMEOUT_MINUTES) {
      cachedSession = undefined;
    } else {
      cachedSession = { ...cachedSession, created: now };
      await commonStorage.set({ key: SESSION_KEY, value: cachedSession });
    }
  }

  if (cachedSession === undefined) {
    cachedSession = { id: globalThis.crypto.randomUUID(), created: now };
    await commonStorage.set({ key: SESSION_KEY, value: cachedSession });
  }

  return cachedSession.id;
}

const persistentStorage = createChromeStorage({
  keyPrefix: 'common',
  type: StorageType.Local,
  suppressSplitIncognito: true,
});

const CLIENT_ID_KEY = 'client-id';
let cachedClientId: string | undefined;

export async function getClientId(): Promise<string> {
  if (cachedClientId === undefined) {
    cachedClientId = await persistentStorage.get({ key: CLIENT_ID_KEY });
  }
  if (cachedClientId === undefined) {
    cachedClientId = globalThis.crypto.randomUUID();
    await persistentStorage.set({ key: CLIENT_ID_KEY, value: cachedClientId });
  }
  return cachedClientId;
}

// ---------------------------------------------------------------------------
// Utility: capitalize
// ---------------------------------------------------------------------------

export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// ---------------------------------------------------------------------------
// CSS Module class names (obfuscated CSS hashes)
// ---------------------------------------------------------------------------

const rootStyles = { root: 'QgIc5pw' };

// ---------------------------------------------------------------------------
// Gap / Spacing system
// ---------------------------------------------------------------------------

const GAP_BASE = 4;

type GapSize = 'xs' | 's' | 'm' | 'l' | 'xl' | '2xl' | '3xl' | '4xl';

const GAP_SIZE_NAMES: GapSize[] = ['xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl'];

const gapSizeMap = GAP_SIZE_NAMES.reduce((map, name, index) => {
  map.set(name, GAP_BASE * (index + 1));
  return map;
}, new Map<GapSize, number>());

function formatGapValue(value: number, suffix?: string): string {
  return suffix ? `${value}${suffix}` : `${value}`;
}

function resolveGap(gap: GapSize | number): number {
  return gapSizeMap.get(gap as GapSize) || (gap as number);
}

function resolveGapStyle(gap: GapSize | number | (GapSize | number)[]): string | number {
  if (Array.isArray(gap)) {
    return gap
      .map((g) => {
        const resolved = resolveGap(g);
        return typeof resolved === 'number' ? formatGapValue(resolved, 'px') : resolved;
      })
      .join(' ');
  }
  if (typeof gap !== 'object') {
    return resolveGap(gap);
  }
  return GAP_BASE;
}

// ---------------------------------------------------------------------------
// Flex Layout Component
// ---------------------------------------------------------------------------

const flexStyles = {
  inline: 'ZMjvoQy',
  block: '_04dYBVh',
  horizontal: 'Ef9LMlQ',
  vertical: '_-64e1S7',
};

export interface FlexProps extends React.HTMLAttributes<HTMLElement> {
  as?: React.ElementType;
  children?: React.ReactNode;
  type?: 'horizontal' | 'vertical';
  display?: 'inline' | 'block';
  gap?: GapSize | number;
  align?: React.CSSProperties['alignItems'];
  justify?: React.CSSProperties['justifyContent'];
  wrap?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const Flex: React.FC<FlexProps> = ({
  as: Component = 'div',
  children,
  type = 'horizontal',
  display = 'inline',
  gap = GAP_BASE,
  align,
  justify,
  wrap = true,
  className,
  style,
  ...rest
}) => {
  const combinedClassName = classNames(className, {
    [flexStyles.horizontal]: type === 'horizontal',
    [flexStyles.vertical]: type === 'vertical',
    [flexStyles.inline]: display === 'inline',
    [flexStyles.block]: display === 'block',
  });

  return React.createElement(
    Component,
    {
      className: combinedClassName,
      style: {
        gap: gap ? resolveGapStyle(gap) : undefined,
        alignItems: align,
        justifyContent: justify,
        flexWrap: wrap ? undefined : 'nowrap',
        ...style,
      },
      ...rest,
    },
    children
  );
};

// ---------------------------------------------------------------------------
// Icon System
// ---------------------------------------------------------------------------

const iconStyles = { icon: 'J8kHJ1t' };

/**
 * Icon names mapped to inline SVG data URIs.
 * The original code embeds full Font Awesome & custom SVGs as data:image/svg+xml strings.
 * Below we keep the mapping by name; the actual data URIs are omitted for brevity
 * but would be the original base64/percent-encoded SVGs from the extension assets.
 */
const ICON_MAP: Record<string, string> = {
  android: 'data:image/svg+xml,...', // Android robot icon
  apple: 'data:image/svg+xml,...', // Apple logo
  arrow: 'data:image/svg+xml,...', // Down arrow
  calculator: 'data:image/svg+xml,...', // Calculator
  calendar: 'data:image/svg+xml,...', // Calendar
  check: 'data:image/svg+xml,...', // Checkmark
  chevron: 'data:image/svg+xml,...', // Chevron down
  circleCheck: 'data:image/svg+xml,...', // Circle with check
  circleClose: 'data:image/svg+xml,...', // Circle with X
  circleInfoFill: 'data:image/svg+xml,...', // Info circle filled
  clock: 'data:image/svg+xml,...', // Clock
  cloud: 'data:image/svg+xml,...', // Cloud
  connectorOff: 'data:image/svg+xml,...', // Connector scissors
  copy: 'data:image/svg+xml,...', // Copy/clipboard
  cross: 'data:image/svg+xml,...', // X/close
  crown: 'data:image/svg+xml,...', // Crown/premium
  desktop: 'data:image/svg+xml,...', // Desktop monitor
  download: 'data:image/svg+xml,...', // Download arrow
  feedback: 'data:image/svg+xml,...', // Chat bubble
  link: 'data:image/svg+xml,...', // External link
  location: 'data:image/svg+xml,...', // Map pin
  message: 'data:image/svg+xml,...', // Message bubble
  play: 'data:image/svg+xml,...', // Play triangle
  plus: 'data:image/svg+xml,...', // Plus sign
  profile: 'data:image/svg+xml,...', // User profile
  questionCircle: 'data:image/svg+xml,...', // Question mark circle
  rocket: 'data:image/svg+xml,...', // Rocket
  ruble: 'data:image/svg+xml,...', // Ruble currency
  sale: 'data:image/svg+xml,...', // Sale badge
  settings: 'data:image/svg+xml,...', // Settings gear
  signIn: 'data:image/svg+xml,...', // Sign in arrow
  signOut: 'data:image/svg+xml,...', // Sign out arrow
  star: 'data:image/svg+xml,...', // Star filled
  stopCircle: 'data:image/svg+xml,...', // Stop circle
  target: 'data:image/svg+xml,...', // Target/crosshair
  telegram: 'data:image/svg+xml,...', // Telegram paper plane
  trash: 'data:image/svg+xml,...', // Trash can
  warehouseCart: 'data:image/svg+xml,...', // Warehouse cart
  warning: 'data:image/svg+xml,...', // Warning triangle
};

export type IconName = keyof typeof ICON_MAP;

export interface IconProps extends React.HTMLAttributes<HTMLElement> {
  name: IconName;
  rotate?: number;
  className?: string;
  style?: React.CSSProperties;
  onClick?: React.MouseEventHandler;
}

/**
 * Renders an icon using CSS mask-image. The icon is an `<i>` element
 * whose mask-image is set to the SVG data URI for the given icon name.
 */
export const Icon: React.FC<IconProps> & Record<string, React.FC<Omit<IconProps, 'name'>>> = (({
  name,
  rotate,
  className,
  style,
  onClick,
  ...rest
}: IconProps) => {
  const computedStyle = React.useMemo(() => {
    let iconUrl: string | undefined;

    if (ICON_MAP[name]) {
      try {
        iconUrl = ICON_MAP[name].startsWith('data:image/')
          ? ICON_MAP[name]
          : chrome.runtime.getURL(ICON_MAP[name]).split('#id')[0];
      } catch {
        iconUrl = undefined;
      }
    }

    return {
      ...style,
      maskImage: iconUrl ? `url("${iconUrl}")` : undefined,
      transform: rotate ? `rotate(${rotate}deg)` : undefined,
    };
  }, [style, rotate, name]);

  return React.createElement('i', {
    className: classNames(iconStyles.icon, className),
    style: computedStyle,
    onClick,
    ...rest,
  });
}) as any;

// Dynamically create named sub-components like Icon.Rocket, Icon.Warning, etc.
Object.keys(ICON_MAP).forEach((iconName) => {
  const displayName = capitalize(iconName);
  const IconComponent: React.FC<Omit<IconProps, 'name'>> = (props) =>
    React.createElement(Icon, { name: iconName as IconName, ...props });
  IconComponent.displayName = `Icon.${displayName}`;
  (Icon as any)[displayName] = IconComponent;
});

// ---------------------------------------------------------------------------
// Logo Components
// ---------------------------------------------------------------------------

const logoStyles = {
  logo: '_28EN7Wt',
  logoTitle: '_5L33VNz',
  logoVersion: 'YBFwZA8',
};

type LogoColorVariant = 'dev' | 'prod' | 'white' | 'black';

const LOGO_COLORS: Record<LogoColorVariant, [string, string, string]> = {
  dev: ['#d68ba5', '#ffc2c4', '#f8a3b1'],
  prod: ['#55a5ff', '#41f1ff', '#00c6ff'],
  white: ['rgba(255,255,255,0.65)', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,1)'],
  black: ['rgba(0,0,0,0.65)', 'rgba(0,0,0,0.75)', 'rgba(0,0,0,1)'],
};

export interface LogoSvgProps extends React.SVGAttributes<SVGSVGElement> {
  className?: string;
  variant?: LogoColorVariant;
}

/** The EVIRMA "V" logo as an inline SVG with three gradient paths. */
export const LogoSvg: React.FC<LogoSvgProps> = ({ className, variant, ...rest }) => {
  const colors = variant ? LOGO_COLORS[variant] : LOGO_COLORS.prod;

  return React.createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 -24 120.5 120.5',
      className: classNames(logoStyles.logo, className),
      ...rest,
    },
    React.createElement('path', {
      fill: colors[0],
      d: 'M92,37.43l-25.7,25.7a25.91,25.91,0,0,1-36.65,0L5.8,39.27,36.1,9a9.18,9.18,0,0,1,13,0h0l-30.3,30.3,17.4,17.4a16.69,16.69,0,0,0,23.6,0L85.5,30.94Z',
    }),
    React.createElement('path', {
      fill: colors[1],
      d: 'M29.54,39.32l25.7-25.7a25.91,25.91,0,0,1,36.65,0l23.85,23.85-30.3,30.3a9.18,9.18,0,0,1-13,0h0l30.3-30.3-17.4-17.4a16.69,16.69,0,0,0-23.6,0L36,45.81Z',
    }),
    React.createElement('path', {
      fill: colors[2],
      d: 'M80.09,25.53,54.41,51.22a9.18,9.18,0,0,1-13,0h0L67.12,25.53a9.18,9.18,0,0,1,13,0Z',
    })
  );
};

export interface LogoTitleProps {
  className?: string;
}

/** Displays the public app name text. */
export const LogoTitle: React.FC<LogoTitleProps> = ({ className }) => {
  return React.createElement(
    'span',
    { className: classNames(className, logoStyles.logoTitle) },
    appConfig.appNamePublic
  );
};

export interface LogoVersionProps {
  className?: string;
  classNames?: { name?: string; version?: string };
}

/** Displays the app name with a version badge. */
export const LogoWithVersion: React.FC<LogoVersionProps> = ({ className, classNames: cn }) => {
  return React.createElement(
    Flex,
    { type: 'horizontal', align: 'center', gap: 's' as any, className },
    React.createElement(LogoTitle, { className: cn?.name }),
    React.createElement(
      'span',
      { className: classNames(cn?.version, logoStyles.logoVersion) },
      `v${appConfig.release}`
    )
  );
};

export interface LogoProps {
  className?: string;
  classNames?: {
    wrapper?: string;
    logo?: string;
    name?: string;
    version?: string;
  };
  style?: React.CSSProperties;
  withVersion?: boolean;
}

/** Full logo component: SVG icon + title, optionally with version. */
export const Logo: React.FC<LogoProps> = ({
  className,
  classNames: cn,
  style,
  withVersion = false,
  ...rest
}) => {
  return React.createElement(
    Flex,
    {
      type: 'horizontal',
      align: 'center',
      className: classNames(className, cn?.wrapper),
      style,
      ...rest,
    },
    React.createElement(LogoSvg, { className: cn?.logo }),
    withVersion
      ? React.createElement(LogoWithVersion, { classNames: cn })
      : React.createElement(LogoTitle, { className: cn?.name })
  );
};

// ---------------------------------------------------------------------------
// Spinner
// ---------------------------------------------------------------------------

const spinnerStyles = {
  spinner: '_6-x7Ih7',
  path: 'IOU3KZm',
};

export interface SpinnerProps extends React.SVGAttributes<SVGSVGElement> {
  className?: string;
}

/** Animated circular spinner (SVG circle with CSS animation). */
export const Spinner: React.FC<SpinnerProps> = ({ className, ...rest }) => {
  const mountTime = React.useRef(Date.now());
  const spinnerDelay = -(mountTime.current % 2000);
  const pathDelay = -(mountTime.current % 1500);
  const combinedClassName = classNames(spinnerStyles.spinner, className);

  return React.createElement(
    'svg',
    {
      viewBox: '-24 -24 48 48',
      className: combinedClassName,
      ...rest,
      style: { animationDelay: `${spinnerDelay}ms` },
    },
    React.createElement('circle', {
      className: spinnerStyles.path,
      cx: '0',
      cy: '0',
      r: '20',
      fill: 'none',
      strokeWidth: '0.25rem',
      style: { animationDelay: `${pathDelay}ms` },
    })
  );
};

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

const buttonStyles = {
  button: 'XQb5YQV',
  default: '_9v2nV6V',
  grey: '_4dxuizz',
  purple: '_05TYeoh',
  blue: 'MdtXNQH',
  white: 'NtB7QvG',
  small: 'oBIqaki',
  middle: 'qAe-kdq',
  smallGrid: 'bHZsfcz',
  link: '_11bQrns',
  text: 'kZIJh9X',
  transparent: 'lguzAj3',
};

export type ButtonType = 'default' | 'purple' | 'grey' | 'blue' | 'white' | 'transparent' | 'link';
export type ButtonSize = 'default' | 'small' | 'middle' | 'small-grid';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
  children?: React.ReactNode;
  isLoading?: boolean;
  disabled?: boolean;
  htmlType?: 'button' | 'submit' | 'reset';
  type?: ButtonType;
  size?: ButtonSize;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
}

/** Styled button component with loading state, variants, and sizes. */
export const Button: React.FC<ButtonProps> = ({
  className,
  children,
  isLoading,
  disabled,
  htmlType = 'button',
  type = 'default',
  size = 'default',
  prefix,
  suffix,
  ...rest
}) => {
  const combinedClassName = classNames(className, {
    [buttonStyles.button]: type !== 'link',
    [buttonStyles.link]: type === 'link',
    [buttonStyles.default]: type === 'default',
    [buttonStyles.purple]: type === 'purple',
    [buttonStyles.grey]: type === 'grey',
    [buttonStyles.blue]: type === 'blue',
    [buttonStyles.white]: type === 'white',
    [buttonStyles.transparent]: type === 'transparent',
    [buttonStyles.small]: size === 'small',
    [buttonStyles.middle]: size === 'middle',
    [buttonStyles.smallGrid]: size === 'small-grid',
  });

  const prefixElement = isLoading ? React.createElement(Spinner) : prefix;
  const suffixElement = !prefixElement && isLoading ? React.createElement(Spinner) : suffix;

  return React.createElement(
    'button',
    {
      ...rest,
      disabled: isLoading ? true : disabled,
      type: htmlType,
      className: combinedClassName,
    },
    React.createElement(
      Flex,
      {
        type: 'horizontal',
        align: 'center',
        gap: type === 'link' ? ('xs' as any) : ('s' as any),
        wrap: false,
        style: { height: '100%' },
      },
      prefixElement,
      React.createElement('span', { className: buttonStyles.text }, children),
      suffixElement
    )
  );
};

// ---------------------------------------------------------------------------
// AlertMessage
// ---------------------------------------------------------------------------

const alertStyles = {
  wrapper: '_4bBfKRs',
  title: 'ryqYzUH',
  close: 'HUue-bN',
  icon: 'yfzkYSx',
  message: 'QQ16oAQ',
  default: 'OubS2Mf',
  warning: 'DTaMxCN',
  error: 'tj4GCnn',
  success: 'bzyittR',
};

export type AlertType = 'default' | 'warning' | 'error' | 'success';

export interface AlertMessageProps {
  type?: AlertType;
  title?: React.ReactNode;
  titleAddon?: React.ReactNode;
  message?: React.ReactNode;
  showLogo?: boolean;
  logo?: React.ReactNode;
  onCloseClick?: () => void;
  style?: React.CSSProperties;
  className?: string;
  buttons?: React.ReactNode;
}

/** A styled alert / notification banner with optional logo, title, close button, and action buttons. */
export const AlertMessage: React.FC<AlertMessageProps> = ({
  type = 'default',
  title,
  titleAddon,
  message,
  showLogo,
  logo,
  onCloseClick,
  style,
  className,
  buttons,
}) => {
  const combinedClassName = classNames(alertStyles.wrapper, className, {
    [alertStyles.default]: type === 'default',
    [alertStyles.warning]: type === 'warning',
    [alertStyles.error]: type === 'error',
    [alertStyles.success]: type === 'success',
  });

  let closeButton: React.ReactNode = null;
  if (onCloseClick) {
    closeButton = React.createElement(
      Flex,
      { as: 'button', align: 'center', className: alertStyles.close, onClick: onCloseClick },
      React.createElement('span', null, 'закрыть'),
      React.createElement(Icon, { name: 'cross' })
    );
  }

  let titleSection: React.ReactNode = null;
  if (title) {
    titleSection = React.createElement(
      React.Fragment,
      null,
      (logo || showLogo) &&
        React.createElement(
          Flex,
          { align: 'center', type: 'horizontal', className: alertStyles.icon },
          logo || React.createElement(LogoSvg)
        ),
      React.createElement(
        Flex,
        { type: 'horizontal', gap: 's' as any, align: 'center', style: { flex: 1 } },
        React.createElement(Icon, { name: 'warning', className: alertStyles.icon }),
        React.createElement('h2', { className: alertStyles.title }, title),
        titleAddon
      )
    );
  }

  let messageSection: React.ReactNode = null;
  if (message) {
    if (titleSection) {
      messageSection = React.createElement('div', { className: alertStyles.message }, message);
    } else {
      messageSection = React.createElement(
        Flex,
        { className: alertStyles.message, gap: 's' as any, align: 'center', style: { width: '100%' } },
        showLogo && React.createElement(LogoSvg, { className: alertStyles.icon }),
        React.createElement('div', { style: { flex: 1 } }, message),
        closeButton
      );
    }
  }

  return React.createElement(
    Flex,
    { type: 'vertical', gap: 's' as any, className: combinedClassName, style },
    titleSection &&
      React.createElement(
        Flex,
        { type: 'horizontal', gap: 's' as any, align: 'center' },
        titleSection,
        buttons,
        closeButton
      ),
    messageSection
  );
};

// ---------------------------------------------------------------------------
// Google Analytics (Measurement Protocol)
// ---------------------------------------------------------------------------

const GA_COLLECT_URL = 'https://www.google-analytics.com/mp/collect';
const GA_MEASUREMENT_ID = 'G-9FCF3JCFL2';
const GA_API_SECRET = 'ves0ckUVQViSJpB_rOwwtA';
const GA_ENGAGEMENT_TIME_MSEC = 100;

interface AnalyticsEventParams {
  [key: string]: any;
}

async function sendAnalyticsEvent(
  eventName: string,
  params: AnalyticsEventParams | AnalyticsEventParams[]
): Promise<Response> {
  const baseParams = {
    session_id: await getSessionId(),
    engagement_time_msec: GA_ENGAGEMENT_TIME_MSEC,
    debug_mode: appConfig.isDev,
  };

  const events = (Array.isArray(params) ? params : [params]).map((p) => ({
    name: eventName,
    params: { ...baseParams, ...p },
  }));

  return fetch(`${GA_COLLECT_URL}?measurement_id=${GA_MEASUREMENT_ID}&api_secret=${GA_API_SECRET}`, {
    method: 'POST',
    body: JSON.stringify({
      client_id: await getClientId(),
      events,
    }),
  });
}

function trackEvent(eventName: string, params: AnalyticsEventParams | AnalyticsEventParams[]): void {
  sendAnalyticsEvent(eventName, params).catch(() => {});
}

export const analytics = {
  pageView: (pageTitle: string) => {
    trackEvent('page_view', {
      page_title: pageTitle,
      page_location: document.location.href.replace(/\d+/gi, '__id__'),
    });
  },
  click: (id: string) => trackEvent('click', { id }),
  advClick: (id: string) => trackEvent('adv_click', { id }),
  advView: (id: string) => trackEvent('adv_view', { id }),
  noTgClick: (id: string) => trackEvent('auth_notg_click', { id }),
  custom: (eventName: string, ids: string | string[]) =>
    trackEvent(eventName, Array.isArray(ids) ? ids.map((id) => ({ id })) : { id: ids }),
};
