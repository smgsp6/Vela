import { CheckOutlined, CloseOutlined, DownOutlined, PlusOutlined } from '@ant-design/icons';
import { ConfigProvider, Select as DesktopSelect } from 'antd';
import type { DefaultOptionType, RefSelectProps, SelectProps } from 'antd/es/select';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useMediaQuery } from '@/hooks/useMediaQuery';
import { dismissMobileKeyboard, findMobileFormScroll } from '@/utils/mobileKeyboardViewport';
import { registerTelegramBackAction, requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import './FormSelect.css';

type ChoiceValue = string | number;
export const MobileChoiceContext = createContext(false);
type Props<Value, Option extends DefaultOptionType> = SelectProps<Value, Option> & {
  ref?: Ref<RefSelectProps>;
  presentation?: 'inline' | 'sheet';
};

// Selections with grouped values or externally managed search use their original
// control. Flat options can share a mobile picker without changing form values.
function canUsePicker<Value, Option extends DefaultOptionType>(props: Props<Value, Option>) {
  const search = typeof props.showSearch === 'object' ? props.showSearch : undefined;
  return (
    props.options &&
    props.options.every(
      ({ value, children }) =>
        (typeof value === 'string' || typeof value === 'number') && !children,
    ) &&
    !(
      props.mode === 'tags' ||
      props.labelInValue ||
      props.fieldNames ||
      props.children ||
      props.open !== undefined ||
      props.defaultOpen ||
      props.labelRender ||
      props.dropdownRender ||
      props.optionLabelProp ||
      props.prefix ||
      props.onSearch ||
      props.searchValue !== undefined ||
      props.filterSort ||
      search?.onSearch ||
      search?.searchValue !== undefined ||
      search?.filterSort
    )
  );
}

function MobilePicker<Value, Option extends DefaultOptionType>({
  ref,
  presentation = 'inline',
  ...props
}: Props<Value, Option>) {
  const { t } = useTranslation();
  const { componentDisabled } = ConfigProvider.useConfig();
  const trigger = useRef<HTMLButtonElement>(null);
  const inlinePicker = useRef<HTMLDivElement>(null);
  const returnScroll = useRef<{ element: HTMLElement; top: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const popupId = useId();
  const [internal, setInternal] = useState(props.defaultValue);
  const options = props.options ?? [];
  const multiple = props.mode === 'multiple';
  const disabled = props.disabled ?? componentDisabled;
  const value = 'value' in props ? props.value : internal;
  const values: ChoiceValue[] = Array.isArray(value)
    ? value
    : value == null
      ? []
      : [value as ChoiceValue];
  const search = typeof props.showSearch === 'object' ? props.showSearch : undefined;
  const filter = search?.filterOption ?? props.filterOption;
  const searchable =
    options.length > 0 && props.showSearch !== false &&
    (Boolean(props.showSearch) || options.length > 5);
  const shown = options.filter(
    (option) =>
      !query ||
      filter === false ||
      (typeof filter === 'function'
        ? filter(query, option)
        : String(option.title ?? (typeof option.label === 'string' ? option.label : option.value))
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase())),
  );
  const openPicker = () => {
    if (disabled) return;
    if (open) {
      close();
      return;
    }
    if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
    const formScroll = findMobileFormScroll(trigger.current);
    returnScroll.current = formScroll ? { element: formScroll, top: formScroll.scrollTop } : null;
    trigger.current?.focus({ preventScroll: true });
    setTitle(
      props['aria-label'] ||
        trigger.current?.labels?.[0]?.textContent?.trim() ||
        t('commandPalette.select'),
    );
    setQuery('');
    setOpen(true);
    props.onOpenChange?.(true);
  };
  const close = () => {
    if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
    setOpen(false);
    props.onOpenChange?.(false);
    trigger.current?.focus({ preventScroll: true });
  };

  const onOpenChange = props.onOpenChange;
  useLayoutEffect(() => {
    const previous = returnScroll.current;
    if (open) {
      if (!previous || !trigger.current || !inlinePicker.current) return;
      const scroll = previous.element;
      const viewport = scroll.getBoundingClientRect();
      const scrollStyle = getComputedStyle(scroll);
      const topInset = Math.max(8, Number.parseFloat(scrollStyle.scrollPaddingTop) || 0);
      const bottomInset = Math.max(8, Number.parseFloat(scrollStyle.scrollPaddingBottom) || 0);
      const footer = scroll.parentElement?.querySelector(':scope > .vela-mobile-bottom-bar');
      const footerTop = footer?.getClientRects().length ? footer.getBoundingClientRect().top : viewport.bottom;
      const control = trigger.current.getBoundingClientRect();
      const options = inlinePicker.current.querySelector('.vela-form-picker-options');
      const firstChoice = options?.querySelector('button:not(:disabled):not([aria-pressed="true"])')
        ?? options?.firstElementChild ?? inlinePicker.current;
      const choiceBottom = Math.min(firstChoice.getBoundingClientRect().bottom,
        options?.getBoundingClientRect().bottom ?? Infinity);
      const visibleBottom = Math.min(viewport.bottom - bottomInset, footerTop - 8);
      // Reveal the choices without pushing their trigger above the scroll area.
      const shift = Math.min(choiceBottom - visibleBottom, control.top - viewport.top - topInset);
      if (shift > 0) scroll.scrollTop += shift;
      return;
    }
    returnScroll.current = null;
    if (previous?.element.isConnected) previous.element.scrollTop = previous.top;
  }, [open]);
  useEffect(() => {
    if (!open || presentation === 'sheet') return;
    return registerTelegramBackAction(() => {
      setOpen(false);
      onOpenChange?.(false);
      trigger.current?.focus({ preventScroll: true });
    }, 3);
  }, [open, onOpenChange, presentation]);
  useImperativeHandle(ref, () => ({
    focus: (options) => trigger.current?.focus(options),
    blur: () => trigger.current?.blur(),
    scrollTo: () => {},
    nativeElement: trigger.current!,
  }));

  const commit = (next: Value, selected: Option | Option[]) => {
    if (!('value' in props)) setInternal(next);
    props.onChange?.(next, selected);
  };
  const choose = (item: Option) => {
    const key = item.value as ChoiceValue;
    if (multiple) {
      const selected = values.includes(key);
      const next = selected ? values.filter((value) => value !== key) : [...values, key];
      const selectedOptions = next.map(
        (value) => options.find((option) => option.value === value) ?? ({ value } as Option),
      );
      commit(next as Value, selectedOptions);
      if (selected) props.onDeselect?.(key as never, item);
      else props.onSelect?.(key as never, item);
      return;
    }
    if (!values.includes(key)) commit(key as Value, item);
    props.onSelect?.(key as never, item);
    close();
  };
  const clear = () => {
    commit((multiple ? [] : undefined) as Value, []);
    props.onClear?.();
    close();
  };

  const display = values.map((key, index) => {
    const option = options.find((item) => item.value === key);
    return <span key={index}>{option?.label ?? key}</span>;
  });
  const optionsList = (
    <div className="vela-form-picker-options" data-multiple={multiple || undefined} aria-busy={props.loading || undefined}
      onPointerDown={(event) => {
        if (!(event.target instanceof Element) || !event.target.closest('button')) return;
        if ((multiple && event.pointerType === 'touch') ||
            document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
      }}>
      {props.allowClear && values.length > 0 && (
        <button type="button" onClick={clear}>
          {t('clear')}
        </button>
      )}
      {shown.map((item, index) => {
        const selected = values.includes(item.value as ChoiceValue);
        return (
          <button
            key={String(item.value)}
            type="button"
            aria-pressed={selected}
            disabled={
              item.disabled ||
              (multiple && !selected && values.length >= (props.maxCount ?? Infinity))
            }
            onClick={() => choose(item)}
          >
            <span>{props.optionRender?.({
              key: item.key ?? item.value as ChoiceValue,
              value: item.value as ChoiceValue,
              label: item.label,
              data: item,
            }, { index }) ?? item.label ?? item.value}</span>
            {multiple ? (
              <span className="vela-form-picker-check" aria-hidden="true">
                {selected && <CheckOutlined />}
              </span>
            ) : selected && <CheckOutlined aria-hidden />}
          </button>
        );
      })}
      {shown.length === 0 && (
        <p role="status">{props.loading ? t('loading') : props.notFoundContent ?? t('noData')}</p>
      )}
    </div>
  );
  const pickerOptions = (
    <>
      {searchable && (
        <input
          type="search"
          enterKeyHint="search"
          aria-label={t('search')}
          placeholder={t('search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {props.popupRender ? props.popupRender(optionsList) : optionsList}
    </>
  );

  return (
    <div className="vela-form-choice-field"
      onBlur={(event) => {
        if (!open || presentation === 'sheet' || !event.relatedTarget || event.currentTarget.contains(event.relatedTarget)) return;
        returnScroll.current = null;
        setOpen(false);
        props.onOpenChange?.(false);
      }}
      onKeyDown={(event) => {
        if (open && presentation === 'inline' && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
          else close();
        }
      }}>
      <button
        ref={trigger}
        id={props.id}
        type="button"
        role="combobox"
        disabled={disabled}
        className={['vela-form-choice', props.className, props.rootClassName]
          .filter(Boolean)
          .join(' ')}
        style={props.style}
        aria-label={props['aria-label']}
        aria-labelledby={props['aria-labelledby']}
        aria-describedby={props['aria-describedby']}
        aria-invalid={props['aria-invalid'] ?? (props.status === 'error' || undefined)}
        aria-expanded={open}
        aria-busy={props.loading || undefined}
        aria-controls={open ? popupId : undefined}
        onPointerDown={(event) => event.preventDefault()}
        onClick={openPicker}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
      >
        <span className="vela-form-choice-value" data-placeholder={!display.length || undefined}>
          {display.length ? display : (props.placeholder ?? t('commandPalette.select'))}
        </span>
        <DownOutlined aria-hidden />
      </button>
      {open && presentation === 'sheet' && (
        <MobilePanelSurface mode="sheet" className="vela-form-choice-sheet" title={title}
          id={popupId} onClose={close} backPriority={3} bottomBack
          footer={multiple && <button type="button" className="vela-form-picker-done" onClick={close}>{t('done')}</button>}>
          <div className="vela-form-picker">{pickerOptions}</div>
        </MobilePanelSurface>
      )}
      {open && presentation === 'inline' && (
        <div ref={inlinePicker} className="vela-form-picker" id={popupId} role="group" aria-label={title}>
          {pickerOptions}
          {multiple && (
            <button type="button" className="vela-form-picker-done" onPointerDown={(event) => {
              if (document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
            }} onClick={close}>{t('done')}</button>
          )}
        </div>
      )}
    </div>
  );
}

function MobileTags<Value, Option extends DefaultOptionType>({
  ref,
  ...props
}: Props<Value, Option>) {
  const { t } = useTranslation();
  const { componentDisabled } = ConfigProvider.useConfig();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [internal, setInternal] = useState(props.defaultValue);
  const value = 'value' in props ? props.value : internal;
  const tags: ChoiceValue[] = Array.isArray(value) ? value : [];
  const options = props.options ?? [];
  const disabled = props.disabled ?? componentDisabled;
  const maxCount = props.maxCount ?? Infinity;
  const separators = Array.isArray(props.tokenSeparators) ? props.tokenSeparators : [];

  useImperativeHandle(ref, () => ({
    focus: (options) => input.current?.focus(options),
    blur: () => input.current?.blur(),
    scrollTo: () => {},
    nativeElement: input.current!,
  }));

  function update(next: ChoiceValue[]) {
    if (!('value' in props)) setInternal(next as Value);
    props.onChange?.(
      next as Value,
      next.map(
        (value) =>
          options.find((option) => option.value === value) ?? ({ value, label: value } as Option),
      ),
    );
  }

  function add(text: string) {
    let parts = [text];
    for (const separator of separators) {
      if (separator) parts = parts.flatMap((part) => part.split(separator));
    }
    const clean = parts.map((part) => part.trim()).filter(Boolean);
    const next = [...new Set([...tags, ...clean])].slice(0, Math.max(tags.length, maxCount));
    if (next.length !== tags.length) update(next);
    setDraft('');
  }

  return (
    <div className="vela-form-tags" style={props.style}>
      {tags.length > 0 && (
        <ul>
          {tags.map((tag) => (
            <li key={String(tag)}>
              <span>{options.find((option) => option.value === tag)?.label ?? tag}</span>
              <button
                type="button"
                aria-label={`${t('remove')} ${tag}`}
                disabled={disabled}
                onClick={() => update(tags.filter((value) => value !== tag))}
              >
                <CloseOutlined aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="vela-form-tag-entry">
        <input
          ref={input}
          id={props.id}
          type="text"
          enterKeyHint="done"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          aria-label={props['aria-label']}
          aria-labelledby={props['aria-labelledby']}
          aria-describedby={props['aria-describedby']}
          aria-invalid={props['aria-invalid']}
          placeholder={typeof props.placeholder === 'string' ? props.placeholder : undefined}
          value={draft}
          onChange={(event) => {
            const text = event.target.value;
            if (
              !(event.nativeEvent as InputEvent).isComposing &&
              separators.some((separator) => separator && text.includes(separator))
            )
              add(text);
            else setDraft(text);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            add(draft);
          }}
          onBlur={(event) => {
            if (draft.trim()) add(draft);
            props.onBlur?.(event);
          }}
        />
        <button
          type="button"
          disabled={disabled || !draft.trim() || tags.length >= maxCount}
          aria-label={t('add')}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => add(draft)}
        >
          <PlusOutlined aria-hidden />
        </button>
      </div>
      {props.open !== false &&
        options.some(
          (option) => !option.disabled && !tags.includes(option.value as ChoiceValue),
        ) && (
          <details>
            <summary>{t('commandPalette.select')}</summary>
            <div className="vela-form-tag-options">
              {options.map((option) =>
                option.disabled || tags.includes(option.value as ChoiceValue) ? null : (
                  <button
                    type="button"
                    key={String(option.value)}
                    disabled={disabled || tags.length >= maxCount}
                    onClick={() => update([...tags, option.value as ChoiceValue])}
                  >
                    {option.label ?? option.value}
                  </button>
                ),
              )}
            </div>
          </details>
        )}
      {props.allowClear && tags.length > 0 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            update([]);
            props.onClear?.();
          }}
        >
          {t('clear')}
        </button>
      )}
    </div>
  );
}

export default function Select<
  Value = unknown,
  Option extends DefaultOptionType = DefaultOptionType,
>({ presentation, ...props }: Props<Value, Option>) {
  const { isMobile } = useMediaQuery();
  if (isMobile && props.mode === 'tags' && typeof props.tokenSeparators !== 'function')
    return <MobileTags {...props} />;
  return isMobile && canUsePicker(props) ? (
    <MobilePicker {...props} presentation={presentation} />
  ) : (
    <DesktopSelect {...props} />
  );
}

export function ScopedFormSelect<
  Value = unknown,
  Option extends DefaultOptionType = DefaultOptionType,
>(props: Props<Value, Option>) {
  const useMobileControls = useContext(MobileChoiceContext);
  return useMobileControls ? <Select {...props} /> : <DesktopSelect {...props} />;
}
