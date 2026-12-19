import {
  defineAsyncComponent,
  defineComponent,
  h,
  type AsyncComponentLoader,
  type Component,
} from 'vue';

export type AsyncModeVariant = 'page' | 'sandbox' | 'drawer';

export interface AsyncModeViewOptions {
  label: string;
  variant?: AsyncModeVariant;
  onRetry: () => void;
  onClose?: () => void;
  delay?: number;
  timeout?: number;
}

function createLoadingPlaceholder(label: string, variant: AsyncModeVariant): Component {
  return defineComponent({
    name: `AsyncLoading_${variant}`,
    setup() {
      return () => {
        if (variant === 'drawer') {
          return h(
            'aside',
            {
              class: 'async-drawer-placeholder',
              role: 'status',
              'aria-live': 'polite',
              'aria-label': `正在加载${label}`,
            },
            [
              h('div', { class: 'async-drawer-head' }, [
                h('span', { class: 'async-skeleton-bar async-bar-title' }),
                h('span', { class: 'async-loading-caption' }, `正在加载 ${label}…`),
              ]),
              h('div', { class: 'async-drawer-body' }, [
                h('div', { class: 'async-skeleton-block async-block-tall' }),
                h('div', { class: 'async-skeleton-block async-block-mid' }),
              ]),
            ],
          );
        }

        const shellClass =
          variant === 'sandbox'
            ? 'async-view-placeholder is-sandbox'
            : 'async-view-placeholder is-page';

        return h(
          'section',
          {
            class: shellClass,
            role: 'status',
            'aria-live': 'polite',
            'aria-label': `正在加载${label}`,
          },
          [
            h('div', { class: 'async-placeholder-head' }, [
              h('span', { class: 'async-skeleton-bar async-bar-kicker' }),
              h('span', { class: 'async-skeleton-bar async-bar-heading' }),
              h('span', { class: 'async-loading-caption' }, `正在加载 ${label}…`),
            ]),
            h('div', { class: 'async-placeholder-grid' }, [
              h('div', { class: 'async-skeleton-card' }, [
                h('span', { class: 'async-skeleton-bar async-bar-line' }),
                h('span', { class: 'async-skeleton-bar async-bar-line is-short' }),
                h('div', { class: 'async-skeleton-block' }),
              ]),
              h('div', { class: 'async-skeleton-card' }, [
                h('span', { class: 'async-skeleton-bar async-bar-line' }),
                h('span', { class: 'async-skeleton-bar async-bar-line is-short' }),
                h('div', { class: 'async-skeleton-block' }),
              ]),
            ]),
          ],
        );
      };
    },
  });
}

function createErrorFallback(
  label: string,
  variant: AsyncModeVariant,
  onRetry: () => void,
  onClose?: () => void,
): Component {
  return defineComponent({
    name: `AsyncError_${variant}`,
    setup() {
      return () => {
        const isDrawer = variant === 'drawer';
        const wrapperClass = isDrawer
          ? 'async-drawer-placeholder is-error'
          : variant === 'sandbox'
            ? 'async-view-error is-sandbox'
            : 'async-view-error is-page';

        const actionButtons = [
          h(
            'button',
            {
              type: 'button',
              class: 'btn-primary',
              onClick: onRetry,
            },
            '重试加载',
          ),
        ];

        if (isDrawer && onClose) {
          actionButtons.push(
            h(
              'button',
              {
                type: 'button',
                class: 'btn-secondary',
                onClick: onClose,
              },
              '关闭抽屉',
            ),
          );
        }

        return h(
          isDrawer ? 'aside' : 'section',
          {
            class: wrapperClass,
            role: 'alert',
          },
          [
            h('div', { class: 'async-error-card' }, [
              h('p', { class: 'async-error-kicker mono-num' }, 'LOAD ERROR'),
              h('h2', { class: 'async-error-title' }, `${label}加载失败`),
              h(
                'p',
                { class: 'async-error-desc' },
                '未能拉取当前实验模块资源，可能是网络波动或缓存失效所致。你可以立即重试加载。',
              ),
              h('div', { class: 'async-error-actions' }, actionButtons),
            ]),
          ],
        );
      };
    },
  });
}

/**
 * Wraps a lazy-loaded mode view with an editorial loading skeleton and
 * a recoverable error fallback (with Retry) without pulling any extra dependencies.
 */
export function createAsyncModeView<T extends Component>(
  loader: AsyncComponentLoader<T>,
  options: AsyncModeViewOptions,
) {
  const variant = options.variant ?? 'page';
  return defineAsyncComponent({
    loader,
    loadingComponent: createLoadingPlaceholder(options.label, variant),
    errorComponent: createErrorFallback(options.label, variant, options.onRetry, options.onClose),
    delay: options.delay ?? 120,
    timeout: options.timeout ?? 20000,
  });
}
