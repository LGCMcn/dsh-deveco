/**
 * dsh-deveco — Web settings page (client half).
 *
 * A DSH Client module that renders one settings section for the plugin:
 *   - DevEco proxy status / login URL / logout
 *   - OpenAI-compatible gateway enable switch, bind host, and port
 *   - API key (stored in DSH's credential store; never shown after saving)
 *   - source project and developer credits
 *
 * All host calls use the owner-authenticated /deveco-admin route registered by
 * the Host half. Styles use DSH theme tokens (--dsw-alias-*) so the page follows
 * light and dark themes. Every visible string goes through the Client locale
 * service with a local zh/en fallback.
 */
(function () {
  'use strict';

  var NS = 'dsh-deveco';
  var MODULE_URL = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';

  // Resolve the management route against the page's mount root. `/plugins/...`
  // module URLs identify that root for both root and reverse-proxy mounts; in
  // the Electron shell `document.baseURI` supplies it instead.
  function apiBase() {
    try {
      var page = new URL(window.location.href);
      var moduleUrl = MODULE_URL ? new URL(MODULE_URL, page.href) : page;
      var marker = moduleUrl.pathname.indexOf('/plugins/');
      if (moduleUrl.origin === page.origin && marker >= 0) {
        return new URL(moduleUrl.pathname.slice(0, marker + 1), page.origin).href;
      }
      var base = new URL(document.baseURI || page.href);
      if (base.origin === page.origin && !base.pathname.endsWith('/')) base.pathname += '/';
      return base.href.replace(/\/+$/, '') + '/';
    } catch (e) {
      return '/';
    }
  }

  var DICTS = {
    zh: {
      nav: 'DevEco Code',
      title: 'DevEco Code 管理',
      subtitle: '管理华为 DevEco Code 的本地代理、OpenAI 兼容 API 与访问密钥。',
      openaiTitle: 'OpenAI 兼容 API',
      openaiDesc: '在单独的端口上提供 OpenAI Chat Completions 兼容接口；关闭后 DSH 内的 deveco 模型仍可使用。',
      enable: '启用 OpenAI 兼容 API',
      bindHost: '绑定地址',
      bindHostHint: '127.0.0.1 仅本机可访问；0.0.0.0 或局域网 IP 会对其他设备开放，必须先设置 API Key。',
      port: '端口',
      portHint: '默认 17129，不能与内部代理端口相同。',
      apiKey: 'API Key',
      apiKeyConfigured: '已配置（保存在 DSH 凭据存储中）',
      apiKeyNotConfigured: '未配置（仅建议在回环地址下使用）',
      apiKeyPlaceholder: '输入新的 API Key',
      saveApiKey: '保存 API Key',
      clearApiKey: '清除 API Key',
      apiKeySaved: 'API Key 已更新',
      apiKeyCleared: 'API Key 已清除',
      save: '保存设置',
      saving: '保存中…',
      saved: '设置已保存，插件将自动重载',
      saveFailed: '保存失败',
      running: '运行中',
      stopped: '未运行',
      enabled: '已开启',
      disabled: '已关闭',
      notRunning: '未运行',
      statusTitle: '运行状态',
      gatewayState: 'OpenAI 网关',
      internalProxy: '内部代理',
      baseURL: 'API 地址',
      account: '华为账号',
      loggedIn: '已登录',
      loggedOut: '未登录',
      proxyUnknown: '无法获取代理状态',
      login: '打开登录页',
      logout: '退出登录',
      logoutHint: '退出会清除本机保存的华为凭据。',
      loggedOutDone: '已退出登录',
      sourceTitle: '项目与开发者',
      sourceDesc: '本项目由 LGCMcn 维护，问题反馈与更新请访问 GitHub 仓库。',
      pluginDev: '维护者',
      currentRepo: '本项目仓库',
      license: '许可协议',
      dangerTitle: '安全提示',
      dangerText: '向非回环地址开放时，必须设置 API Key；网关使用明文 HTTP，离开本机请放在 TLS 反向代理之后。',
      reload: '刷新状态',
      portInvalid: '端口必须是 1 到 65535 的整数',
      hostRequired: '绑定地址不能为空',
      disclaimerLoading: '正在加载免责声明…',
      disclaimerCheckbox: '我已阅读并同意以上免责声明',
      disclaimerAgree: '同意并启用',
      disclaimerAgreeing: '正在启用…',
      disclaimerDecline: '不同意并停用插件',
      disclaimerDeclining: '正在停用…',
      disclaimerError: '操作失败',
      disclaimerDeclinedTitle: '插件已停用',
      disclaimerDeclinedText: '你未同意免责声明，本插件已停用。可在插件管理中重新启用并再次阅读。',
      disclaimerVersion: '免责声明版本',
      disclaimerScrollHint: '请先将免责声明滚动到底部',
      disclaimerReadDone: '已阅读到底部',
    },
    en: {
      nav: 'DevEco Code',
      title: 'DevEco Code management',
      subtitle: 'Manage the local DevEco Code proxy, the OpenAI-compatible API, and access keys.',
      openaiTitle: 'OpenAI-compatible API',
      openaiDesc: 'Serves an OpenAI Chat Completions-compatible endpoint on its own port. Disabling it leaves the DSH deveco provider working.',
      enable: 'Enable OpenAI-compatible API',
      bindHost: 'Bind host',
      bindHostHint: '127.0.0.1 is local-only; 0.0.0.0 or a LAN IP exposes other devices and requires an API key.',
      port: 'Port',
      portHint: 'Defaults to 17129 and must differ from the internal proxy port.',
      apiKey: 'API key',
      apiKeyConfigured: 'Configured (stored in DSH credentials)',
      apiKeyNotConfigured: 'Not configured (use only on loopback)',
      apiKeyPlaceholder: 'Enter a new API key',
      saveApiKey: 'Save API key',
      clearApiKey: 'Clear API key',
      apiKeySaved: 'API key updated',
      apiKeyCleared: 'API key cleared',
      save: 'Save settings',
      saving: 'Saving…',
      saved: 'Settings saved; the plugin will reload',
      saveFailed: 'Save failed',
      running: 'Running',
      stopped: 'Not running',
      enabled: 'Enabled',
      disabled: 'Disabled',
      notRunning: 'Not running',
      statusTitle: 'Runtime status',
      gatewayState: 'OpenAI gateway',
      internalProxy: 'Internal proxy',
      baseURL: 'API base URL',
      account: 'Huawei account',
      loggedIn: 'Signed in',
      loggedOut: 'Signed out',
      proxyUnknown: 'Unable to read proxy status',
      login: 'Open login page',
      logout: 'Sign out',
      logoutHint: 'Signing out clears the locally stored Huawei credentials.',
      loggedOutDone: 'Signed out',
      sourceTitle: 'Project and developer',
      sourceDesc: 'This project is maintained by LGCMcn. Report issues and find updates at the GitHub repository.',
      pluginDev: 'Maintainer',
      currentRepo: 'Project repository',
      license: 'License',
      dangerTitle: 'Security note',
      dangerText: 'Exposing to a non-loopback address requires an API key. The gateway is plain HTTP; place it behind a TLS reverse proxy when it leaves this machine.',
      reload: 'Refresh status',
      portInvalid: 'Port must be an integer from 1 through 65535',
      hostRequired: 'Bind host cannot be empty',
      disclaimerLoading: 'Loading disclaimer…',
      disclaimerCheckbox: 'I have read and agree to the disclaimer above',
      disclaimerAgree: 'Agree and enable',
      disclaimerAgreeing: 'Enabling…',
      disclaimerDecline: 'Decline and disable plugin',
      disclaimerDeclining: 'Disabling…',
      disclaimerError: 'Action failed',
      disclaimerDeclinedTitle: 'Plugin disabled',
      disclaimerDeclinedText: 'You did not accept the disclaimer, so this plugin has been disabled. Re-enable it from plugin management to read it again.',
      disclaimerVersion: 'Disclaimer version',
      disclaimerScrollHint: 'Scroll to the end of the disclaimer first',
      disclaimerReadDone: 'Read to the end',
    },
  };

  var CREDITS = {
    pluginDev: 'LGCMcn',
    pluginUrl: 'https://github.com/LGCMcn/dsh-deveco',
  };

  window.__ModuleLoader__.load({
    id: 'dsh-deveco',
    factory: function (require) {
      var React = require('react');
      var h = React.createElement;
      var useState = React.useState;
      var useEffect = React.useEffect;
      var useCallback = React.useCallback;
      var useRef = React.useRef;

      var localeService = null;

      function activeLocale() {
        try {
          if (localeService && typeof localeService.getSnapshot === 'function') {
            var snapshot = localeService.getSnapshot();
            if (snapshot && typeof snapshot.active === 'string') {
              return String(snapshot.active).toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
            }
          }
        } catch (e) { /* fall through */ }
        try {
          var lang = (typeof navigator !== 'undefined' && (navigator.language || (navigator.languages && navigator.languages[0]))) || 'zh';
          return String(lang).toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
        } catch (e) {
          return 'en';
        }
      }

      var fallback = DICTS[activeLocale()];
      var translate = function (key) {
        return fallback[key] || DICTS.en[key] || String(key);
      };

      async function request(path, init) {
        var response = await fetch(new URL('deveco-admin' + path, apiBase()).href, Object.assign({
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
        }, init || {}));
        var text = await response.text();
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* non-json */ }
        if (!response.ok || !data || data.ok === false) {
          var message = data && (data.error || data.message);
          throw new Error(message || ('HTTP ' + response.status));
        }
        return data;
      }

      // ---- small presentational helpers ------------------------------------
      var styles = {
        page: {
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          padding: '0 0 24px',
          maxWidth: '860px',
          width: '100%',
          color: 'var(--dsw-alias-label-primary, inherit)',
        },
        header: { display: 'flex', flexDirection: 'column', gap: '4px' },
        h1: { margin: 0, fontSize: '20px', fontWeight: 600, lineHeight: 1.35 },
        subtitle: { margin: 0, fontSize: '13px', lineHeight: 1.55, color: 'var(--dsw-alias-label-secondary, inherit)' },
        card: {
          border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2))',
          borderRadius: '12px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          background: 'var(--dsw-alias-bg-layer-1, transparent)',
        },
        cardTitle: { margin: 0, fontSize: '15px', fontWeight: 600 },
        cardDesc: { margin: 0, fontSize: '12.5px', lineHeight: 1.55, color: 'var(--dsw-alias-label-secondary, inherit)' },
        row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' },
        field: { display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 },
        label: { fontSize: '12.5px', fontWeight: 500, color: 'var(--dsw-alias-label-primary, inherit)' },
        hint: { fontSize: '11.5px', lineHeight: 1.5, color: 'var(--dsw-alias-label-tertiary, inherit)' },
        input: {
          boxSizing: 'border-box',
          width: '100%',
          minHeight: '34px',
          padding: '6px 10px',
          fontSize: '13px',
          color: 'var(--dsw-alias-label-primary, inherit)',
          background: 'var(--dsw-alias-bg-layer-2, transparent)',
          border: '1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35))',
          borderRadius: '8px',
          outline: 'none',
        },
        button: {
          appearance: 'none',
          minHeight: '32px',
          padding: '5px 12px',
          fontSize: '12.5px',
          fontWeight: 500,
          color: 'var(--dsw-alias-label-primary, inherit)',
          background: 'var(--dsw-alias-bg-layer-2, transparent)',
          border: '1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35))',
          borderRadius: '8px',
          cursor: 'pointer',
        },
        buttonPrimary: {
          appearance: 'none',
          minHeight: '32px',
          padding: '5px 14px',
          fontSize: '12.5px',
          fontWeight: 500,
          color: 'var(--dsw-alias-label-on-color, #fff)',
          background: 'var(--dsw-alias-state-business-primary, #2b6cff)',
          border: '1px solid var(--dsw-alias-state-business-primary, #2b6cff)',
          borderRadius: '8px',
          cursor: 'pointer',
        },
        buttonDanger: {
          appearance: 'none',
          minHeight: '32px',
          padding: '5px 12px',
          fontSize: '12.5px',
          fontWeight: 500,
          color: 'var(--dsw-alias-state-error-primary, #c53030)',
          background: 'transparent',
          border: '1px solid var(--dsw-alias-state-error-primary, #c53030)',
          borderRadius: '8px',
          cursor: 'pointer',
        },
        badge: function (tone) {
          var color = tone === 'ok'
            ? 'var(--dsw-alias-state-success-primary, #1f7a4d)'
            : tone === 'warn'
              ? 'var(--dsw-alias-state-warn-label, #9a6700)'
              : 'var(--dsw-alias-label-tertiary, inherit)';
          return {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '12px',
            color: color,
            whiteSpace: 'nowrap',
          };
        },
        dot: function (tone) {
          var color = tone === 'ok'
            ? 'var(--dsw-alias-state-success-primary, #1f7a4d)'
            : tone === 'warn'
              ? 'var(--dsw-alias-state-warn-primary, #b45309)'
              : 'var(--dsw-alias-state-idle-primary, #8a8a8a)';
          return { width: '7px', height: '7px', borderRadius: '50%', background: color, flex: 'none' };
        },
        notice: { fontSize: '12.5px', lineHeight: 1.5, margin: 0 },
        ok: { color: 'var(--dsw-alias-state-success-primary, #1f7a4d)' },
        bad: { color: 'var(--dsw-alias-state-error-primary, #c53030)' },
        pre: {
          margin: 0,
          padding: '8px 10px',
          borderRadius: '8px',
          background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.08))',
          border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2))',
          color: 'var(--dsw-alias-label-primary, inherit)',
          fontSize: '12.5px',
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        },
        link: { color: 'var(--dsw-alias-state-business-primary, #2b6cff)', textDecoration: 'none', fontSize: '12.5px', wordBreak: 'break-all' },
      };

      function Card(props) {
        return h('section', { style: styles.card, 'aria-labelledby': props.id }, props.children);
      }

      function Field(props) {
        return h('label', { style: styles.field, htmlFor: props.htmlFor },
          h('span', { style: styles.label }, props.label),
          props.children,
          props.hint ? h('span', { style: styles.hint }, props.hint) : null,
        );
      }

      function Toggle(props) {
        return h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': props.checked ? 'true' : 'false',
          'aria-label': props.label,
          disabled: props.disabled,
          onClick: function () { props.onChange(!props.checked); },
          style: Object.assign({}, styles.button, props.checked ? {
            borderColor: 'var(--dsw-alias-state-business-primary, #2b6cff)',
            color: 'var(--dsw-alias-state-business-primary, #2b6cff)',
          } : {}),
        }, props.checked ? translate('enabled') : translate('disabled'));
      }

      function DevEcoSettingsPage() {
        var statePair = useState({ loading: true, error: null, settings: null, apiKey: null, proxy: null });
        var state = statePair[0];
        var setState = statePair[1];

        var formPair = useState({ enabled: true, hostname: '127.0.0.1', port: '17129' });
        var form = formPair[0];
        var setForm = formPair[1];

        var keyPair = useState('');
        var keyInput = keyPair[0];
        var setKeyInput = keyPair[1];

        var notePair = useState({ tone: 'ok', text: '' });
        var note = notePair[0];
        var setNote = notePair[1];

        var busyPair = useState('');
        var busy = busyPair[0];
        var setBusy = busyPair[1];

        var applySnapshot = useCallback(function (data) {
          var proxy = data.proxy || null;
          if (data.settings && data.settings.proxyBaseURL) {
            proxy = Object.assign({}, proxy || {}, { proxyBaseURL: data.settings.proxyBaseURL });
          }
          setState({ loading: false, error: null, settings: data.settings, apiKey: data.apiKey, proxy: proxy });
          if (data.settings) {
            setForm({
              enabled: data.settings.enabled !== false,
              hostname: data.settings.hostname || '127.0.0.1',
              port: String(data.settings.port || 17129),
            });
          }
        }, []);

        var load = useCallback(async function () {
          try {
            var data = await request('/settings');
            applySnapshot(data);
          } catch (error) {
            setState(function (prev) {
              return Object.assign({}, prev, { loading: false, error: String(error && error.message || error) });
            });
          }
        }, [applySnapshot]);

        useEffect(function () {
          load();
        }, [load]);

        var showNote = function (tone, key) {
          setNote({ tone: tone, text: typeof key === 'string' && DICTS[fallback === DICTS.zh ? 'zh' : 'en'][key] ? translate(key) : String(key || '') });
        };

        var saveSettings = async function () {
          var port = Number(String(form.port).trim());
          if (!Number.isInteger(port) || port < 1 || port > 65535) {
            showNote('bad', translate('portInvalid'));
            return;
          }
          var hostname = String(form.hostname || '').trim();
          if (!hostname) {
            showNote('bad', translate('hostRequired'));
            return;
          }
          setBusy('save');
          setNote({ tone: 'ok', text: '' });
          try {
            await request('/settings', { method: 'POST', body: JSON.stringify({ enabled: !!form.enabled, hostname: hostname, port: port }) });
            showNote('ok', translate('saved'));
          } catch (error) {
            showNote('bad', String(error && error.message || error));
          } finally {
            setBusy('');
          }
        };

        var saveApiKey = async function (action, value) {
          setBusy('key');
          setNote({ tone: 'ok', text: '' });
          try {
            var body = action === 'clear' ? { action: 'clear' } : { action: 'set', value: value };
            var data = await request('/api-key', { method: 'POST', body: JSON.stringify(body) });
            setState({ loading: false, error: null, settings: data.settings, apiKey: data.apiKey, proxy: data.proxy || state.proxy });
            if (action === 'clear') {
              setKeyInput('');
              showNote('ok', translate('apiKeyCleared'));
            } else {
              setKeyInput('');
              showNote('ok', translate('apiKeySaved'));
            }
          } catch (error) {
            showNote('bad', String(error && error.message || error));
          } finally {
            setBusy('');
          }
        };

        var logout = async function () {
          setBusy('logout');
          setNote({ tone: 'ok', text: '' });
          try {
            await request('/proxy', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
            showNote('ok', translate('loggedOutDone'));
            await load();
          } catch (error) {
            showNote('bad', String(error && error.message || error));
          } finally {
            setBusy('');
          }
        };

        var openLogin = function () {
          var proxyBase = (state.settings && state.settings.proxyBaseURL) || (state.proxy && state.proxy.proxyBaseURL) || 'http://127.0.0.1:17128';
          var url = proxyBase.replace(/\/+$/, '') + '/v2/login';
          try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) { /* ignore */ }
        };

        if (state.loading) {
          return h('div', { style: { padding: '24px', color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: '13px' } }, translate('statusTitle') + '…');
        }
        if (state.error) {
          return h('div', { style: { padding: '24px', color: 'var(--dsw-alias-state-error-primary, #c53030)', fontSize: '13px' } },
            h('p', { style: styles.notice }, state.error),
            h('button', { type: 'button', style: styles.button, onClick: load }, translate('reload')),
          );
        }

        var settings = state.settings || {};
        var apiKey = state.apiKey || {};
        var proxy = state.proxy || {};
        var loggedIn = proxy.logged_in === true;
        var gatewayTone = settings.running ? 'ok' : settings.enabled === false ? 'idle' : 'warn';
        var gatewayText = settings.enabled === false
          ? translate('disabled')
          : settings.running ? translate('running') : translate('notRunning');

        return h('div', { style: styles.page },
          h('header', { style: styles.header },
            h('h1', { style: styles.h1 }, translate('title')),
            h('p', { style: styles.subtitle }, translate('subtitle')),
          ),

          note.text ? h('p', { style: Object.assign({}, styles.notice, note.tone === 'bad' ? styles.bad : styles.ok), role: 'status' }, note.text) : null,

          h(Card, { id: 'deveco-runtime' },
            h('div', { style: styles.row },
              h('h2', { style: styles.cardTitle }, translate('statusTitle')),
              h('button', { type: 'button', style: styles.button, onClick: load }, translate('reload')),
            ),
            h('div', { style: styles.row },
              h('span', { style: styles.badge(gatewayTone) }, h('span', { style: styles.dot(gatewayTone) }), translate('gatewayState') + ' · ' + gatewayText),
              h('span', { style: styles.badge(loggedIn ? 'ok' : 'warn') }, h('span', { style: styles.dot(loggedIn ? 'ok' : 'warn') }), translate('account') + ' · ' + (loggedIn ? translate('loggedIn') : translate('loggedOut'))),
            ),
            settings.baseURL ? h('div', null,
              h('div', { style: styles.label }, translate('baseURL')),
              h('code', { style: styles.pre }, settings.baseURL),
            ) : null,
            settings.error ? h('p', { style: Object.assign({}, styles.notice, styles.bad) }, settings.error) : null,
            h('div', { style: styles.row },
              h('button', { type: 'button', style: styles.buttonPrimary, onClick: openLogin }, translate('login')),
              loggedIn ? h('button', { type: 'button', style: styles.buttonDanger, disabled: busy === 'logout', onClick: logout }, busy === 'logout' ? '…' : translate('logout')) : null,
            ),
            loggedIn ? h('p', { style: styles.hint }, translate('logoutHint')) : null,
          ),

          h(Card, { id: 'deveco-openai' },
            h('h2', { style: styles.cardTitle }, translate('openaiTitle')),
            h('p', { style: styles.cardDesc }, translate('openaiDesc')),
            h('div', { style: styles.row },
              h('span', { style: styles.label }, translate('enable')),
              h(Toggle, { checked: !!form.enabled, label: translate('enable'), onChange: function (value) { setForm(Object.assign({}, form, { enabled: value })); } }),
            ),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(120px, 0.6fr)', gap: '12px' } },
              h(Field, { label: translate('bindHost'), hint: translate('bindHostHint') },
                h('input', { style: styles.input, type: 'text', value: form.hostname, spellCheck: false, onChange: function (e) { setForm(Object.assign({}, form, { hostname: e.target.value })); } }),
              ),
              h(Field, { label: translate('port'), hint: translate('portHint') },
                h('input', { style: styles.input, type: 'number', min: 1, max: 65535, value: form.port, onChange: function (e) { setForm(Object.assign({}, form, { port: e.target.value })); } }),
              ),
            ),
            h('div', { style: styles.row },
              h('button', { type: 'button', style: styles.buttonPrimary, disabled: busy === 'save', onClick: saveSettings }, busy === 'save' ? translate('saving') : translate('save')),
            ),
          ),

          h(Card, { id: 'deveco-api-key' },
            h('h2', { style: styles.cardTitle }, translate('apiKey')),
            h('p', { style: styles.cardDesc }, apiKey.configured ? translate('apiKeyConfigured') : translate('apiKeyNotConfigured')),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', gap: '8px', alignItems: 'center' } },
              h('input', { style: styles.input, type: 'password', autoComplete: 'new-password', placeholder: translate('apiKeyPlaceholder'), value: keyInput, onChange: function (e) { setKeyInput(e.target.value); } }),
              h('button', { type: 'button', style: styles.buttonPrimary, disabled: busy === 'key' || keyInput.trim().length === 0, onClick: function () { saveApiKey('set', keyInput); } }, translate('saveApiKey')),
              h('button', { type: 'button', style: styles.buttonDanger, disabled: busy === 'key' || !apiKey.configured, onClick: function () { saveApiKey('clear'); } }, translate('clearApiKey')),
            ),
          ),

          h(Card, { id: 'deveco-security' },
            h('h2', { style: styles.cardTitle }, translate('dangerTitle')),
            h('p', { style: Object.assign({}, styles.cardDesc, { color: 'var(--dsw-alias-state-warn-label, #9a6700)' }) }, translate('dangerText')),
          ),

          h(Card, { id: 'deveco-source' },
            h('h2', { style: styles.cardTitle }, translate('sourceTitle')),
            h('p', { style: styles.cardDesc }, translate('sourceDesc')),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '8px 12px', alignItems: 'baseline', fontSize: '12.5px' } },
              h('span', { style: styles.hint }, translate('pluginDev')),
              h('span', { style: styles.label }, CREDITS.pluginDev),
              h('span', { style: styles.hint }, translate('currentRepo')),
              h('a', { style: styles.link, href: CREDITS.pluginUrl, target: '_blank', rel: 'noopener noreferrer' }, CREDITS.pluginUrl),
              h('span', { style: styles.hint }, translate('license')),
              h('span', { style: styles.label }, 'Apache-2.0'),
            ),
          ),
        );
      }

      // ---- mandatory first-use disclaimer -----------------------------------

      function DisclaimerView() {
        var statePair = useState({ phase: 'loading', data: null, error: null });
        var state = statePair[0];
        var setState = statePair[1];

        var readPair = useState(false);
        var readToEnd = readPair[0];
        var setReadToEnd = readPair[1];

        var checkPair = useState(false);
        var checked = checkPair[0];
        var setChecked = checkPair[1];

        var busyPair = useState('');
        var busy = busyPair[0];
        var setBusy = busyPair[1];

        var notePair = useState('');
        var note = notePair[0];
        var setNote = notePair[1];

        var scrollerRef = useRef(null);

        // Re-render when DSH switches language while the dialog is open.
        var revPair = useState(0);
        var setRev = revPair[1];
        useEffect(function () {
          if (!localeService || typeof localeService.subscribe !== 'function') return undefined;
          return localeService.subscribe(function () { setRev(function (n) { return n + 1; }); });
        }, []);

        var load = useCallback(function () {
          setState({ phase: 'loading', data: null, error: null });
          request('/disclaimer').then(function (data) {
            setState({ phase: data.accepted ? 'accepted' : 'prompt', data: data, error: null });
          }, function (error) {
            setState({ phase: 'error', data: null, error: String(error && error.message || error) });
          });
        }, []);

        useEffect(function () { load(); }, [load]);

        // If the text fits without scrolling, the whole disclaimer is already
        // visible; otherwise the reader must reach the end of the scroll box.
        useEffect(function () {
          if (state.phase !== 'prompt') return;
          var el = scrollerRef.current;
          if (el && el.scrollHeight <= el.clientHeight + 4) setReadToEnd(true);
        }, [state.phase]);

        if (state.phase === 'loading' || state.phase === 'accepted') return null;

        var overlay = {
          position: 'fixed',
          inset: 0,
          zIndex: 2147483000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          background: 'var(--dsw-alias-bg-mask-3, rgba(0,0,0,0.55))',
          pointerEvents: 'auto',
        };
        var dialog = {
          display: 'flex',
          flexDirection: 'column',
          width: 'min(760px, 100%)',
          maxHeight: 'calc(100vh - 32px)',
          background: 'var(--dsw-alias-bg-layer-1, #fff)',
          color: 'var(--dsw-alias-label-primary, inherit)',
          border: '1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35))',
          borderRadius: '14px',
          boxShadow: 'var(--dsw-elevation-prominent, 0 12px 40px rgba(0,0,0,0.3))',
          overflow: 'hidden',
        };

        if (state.phase === 'error') {
          return h('div', { style: overlay },
            h('div', { style: dialog, role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'deveco-disclaimer-error-title' },
              h('div', { style: { padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '12px' } },
                h('h2', { id: 'deveco-disclaimer-error-title', style: styles.cardTitle }, translate('disclaimerError')),
                h('p', { style: Object.assign({}, styles.cardDesc, styles.bad) }, state.error),
                h('div', { style: styles.row },
                  h('button', { type: 'button', style: styles.buttonPrimary, onClick: load }, translate('reload')),
                ),
              ),
            ),
          );
        }

        if (state.phase === 'declined') {
          return h('div', { style: overlay },
            h('div', { style: dialog, role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'deveco-disclaimer-declined-title' },
              h('div', { style: { padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '12px' } },
                h('h2', { id: 'deveco-disclaimer-declined-title', style: styles.cardTitle }, translate('disclaimerDeclinedTitle')),
                h('p', { style: styles.cardDesc }, translate('disclaimerDeclinedText')),
              ),
            ),
          );
        }

        var data = state.data;
        var locale = activeLocale();
        var text = (data && data.texts && data.texts[locale]) || (data && data.texts && data.texts.en) || { title: '', intro: '', sections: [], footer: '' };

        var agree = async function () {
          if (busy || !readToEnd || !checked) return;
          setBusy('agree');
          setNote('');
          try {
            await request('/disclaimer/accept', {
              method: 'POST',
              body: JSON.stringify({ locale: locale, hash: data.hash, readToEnd: true, acknowledged: true }),
            });
            setState({ phase: 'accepted', data: data, error: null });
          } catch (error) {
            setNote(String(error && error.message || error));
            setBusy('');
          }
        };

        var decline = async function () {
          if (busy) return;
          setBusy('decline');
          setNote('');
          try {
            await request('/disclaimer/decline', { method: 'POST', body: JSON.stringify({}) });
            setState({ phase: 'declined', data: data, error: null });
          } catch (error) {
            setNote(String(error && error.message || error));
            setBusy('');
          }
        };

        var onScroll = function (event) {
          var el = event.currentTarget;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReadToEnd(true);
        };

        var paragraphs = [];
        paragraphs.push(h('p', { key: 'intro', style: styles.cardDesc }, text.intro));
        (text.sections || []).forEach(function (section, index) {
          paragraphs.push(h('h3', { key: 'h-' + index, style: { margin: '16px 0 4px', fontSize: '14px', fontWeight: 600 } }, section.heading));
          paragraphs.push(h('p', { key: 'p-' + index, style: { margin: 0, fontSize: '13px', lineHeight: 1.65 } }, section.body));
        });
        paragraphs.push(h('p', { key: 'footer', style: Object.assign({}, styles.hint, { marginTop: '16px' }) }, text.footer));

        return h('div', { style: overlay },
          h('div', {
            style: dialog,
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'deveco-disclaimer-title',
          },
            h('div', { style: { padding: '18px 22px 12px', borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2))' } },
              h('h2', { id: 'deveco-disclaimer-title', style: Object.assign({}, styles.cardTitle, { fontSize: '18px' }) }, text.title),
              h('p', { style: Object.assign({}, styles.hint, { marginTop: '6px' }) }, translate('disclaimerVersion') + ' ' + data.version + ' · ' + String(data.hash || '')),
            ),
            h('div', { ref: scrollerRef, onScroll: onScroll, tabIndex: 0, style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: '10px', outline: 'none' } }, paragraphs),
            h('div', { style: { padding: '14px 22px', borderTop: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2))', display: 'flex', flexDirection: 'column', gap: '10px' } },
              note ? h('p', { style: Object.assign({}, styles.notice, styles.bad), role: 'alert' }, note) : null,
              h('div', { style: styles.row },
                h('span', { style: styles.hint }, readToEnd ? translate('disclaimerReadDone') : translate('disclaimerScrollHint')),
                h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: readToEnd ? 'pointer' : 'not-allowed', opacity: readToEnd ? 1 : 0.55 } },
                  h('input', {
                    type: 'checkbox',
                    checked: checked,
                    disabled: !readToEnd || busy !== '',
                    onChange: function (e) { setChecked(e.target.checked); },
                  }),
                  h('span', null, translate('disclaimerCheckbox')),
                ),
              ),
              h('div', { style: styles.row },
                h('button', { type: 'button', style: styles.buttonDanger, disabled: busy !== '', onClick: decline }, busy === 'decline' ? translate('disclaimerDeclining') : translate('disclaimerDecline')),
                h('button', { type: 'button', style: Object.assign({}, styles.buttonPrimary, (!readToEnd || !checked || busy !== '') ? { opacity: 0.5, cursor: 'not-allowed' } : {}), disabled: !readToEnd || !checked || busy !== '', onClick: agree }, busy === 'agree' ? translate('disclaimerAgreeing') : translate('disclaimerAgree')),
              ),
            ),
          ),
        );
      }

      function DevecoIcon(props) {
        var size = props && props.size ? props.size : 18;
        return h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': 'true', style: { display: 'block' } },
          h('path', { d: 'M9 18a9 9 0 0 1 9-9h2.2c4.8 0 7.8 3.3 7.8 9s-3 9-7.8 9H18a9 9 0 0 1-9-9Z', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6 }),
          h('path', { d: 'M17 12.5h3.1c2.7 0 4.3 2 4.3 5.5s-1.6 5.5-4.3 5.5H17Z', fill: 'currentColor' }),
          h('circle', { cx: 10, cy: 18, r: 2.2, fill: 'var(--dsw-alias-state-warn-primary, #f0a43a)' }),
        );
      }

      return {
        inject: ['slots'],
        apply: function (ctx) {
          try {
            var locale = ctx.get('locale');
            if (locale) {
              localeService = locale;
              fallback = DICTS[activeLocale()];
            }
            if (locale && typeof locale.register === 'function') {
              var disposeDicts = locale.register(NS, DICTS);
              if (typeof disposeDicts === 'function' && typeof ctx.effect === 'function') {
                ctx.effect(function () { return disposeDicts; });
              }
            }
            if (locale && typeof locale.bind === 'function') {
              var bound = locale.bind(NS);
              if (typeof bound === 'function') {
                translate = function (key) {
                  try {
                    var value = bound(key);
                    if (value) return value;
                  } catch (e) { /* fall back */ }
                  return fallback[key] || DICTS.en[key] || String(key);
                };
              }
            }
          } catch (e) { /* locale service unavailable; fallback dictionary stays */ }

          if (typeof ctx.effect !== 'function' || !ctx.slots) return;

          ctx.effect(function () {
            var disposers = [];
            disposers.push(ctx.slots.inject('settings.section', function () {
              var dispose = ctx.slots.register({
                name: 'settings.section',
                id: 'dsh-deveco',
                order: 36,
                label: function () { return translate('nav'); },
                locale: NS,
              }, function () { return h(DevEcoSettingsPage); });
              disposers.push(dispose);
              return dispose;
            }));
            disposers.push(ctx.slots.inject('settings.section.icon', function () {
              var dispose = ctx.slots.register({
                name: 'settings.section.icon',
                id: 'dsh-deveco',
                locale: NS,
              }, function (iconProps) { return h(DevecoIcon, { size: iconProps && iconProps.size }); });
              disposers.push(dispose);
              return dispose;
            }));
            disposers.push(ctx.slots.inject('shell.overlay', function () {
              var dispose = ctx.slots.register({
                name: 'shell.overlay',
                id: 'dsh-deveco.disclaimer',
                order: 1000,
                locale: NS,
              }, function () { return h(DisclaimerView); });
              disposers.push(dispose);
              return dispose;
            }));
            return function () {
              for (var i = 0; i < disposers.length; i += 1) {
                try { if (typeof disposers[i] === 'function') disposers[i](); } catch (e) { /* ignore */ }
              }
            };
          });
        },
      };
    },
  });
})();
