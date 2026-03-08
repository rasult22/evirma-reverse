/**
 * RC-Tooltip & React-Tag-Autocomplete
 * ====================================
 * Deobfuscated from D59klTH8.js.
 *
 * RC-Tooltip (export key: a6, internal: lz)
 * ------------------------------------------
 * A tooltip component wrapping rc-tooltip.
 * Props include: overlayClassName, trigger (default: ["hover"]),
 * mouseEnterDelay (0), mouseLeaveDelay (0.1), prefixCls ("rc-tooltip"),
 * placement ("right"), destroyTooltipOnHide, etc.
 *
 * React-Tag-Autocomplete (export key: ae, internal: _z)
 * ------------------------------------------------------
 * A tag input with autocomplete suggestions.
 * Props include: activateFirstOption, allowBackspace, allowNew, allowResize,
 * ariaAddedText, ariaDeletedText, classNames, collapseOnSelect,
 * deleteButtonText, delimiterKeys, id ("react-tags"), isDisabled, isInvalid,
 * labelText ("Select tags"), newOptionText, noOptionsText,
 * onAdd, onBlur, onCollapse, onDelete, onExpand, onFocus, onInput,
 * placeholderText ("Add a tag"), selected, suggestions, etc.
 *
 * This is used in the extension for keyword tag inputs and filter UIs.
 */

export { default as Tooltip } from 'rc-tooltip';
export type { TooltipProps } from 'rc-tooltip';

export { default as ReactTags } from 'react-tag-autocomplete';
export type { Tag, TagSuggestion } from 'react-tag-autocomplete';
