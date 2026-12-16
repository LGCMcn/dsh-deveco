// Disclaimer shown on first use. The Host serves this same text to the Web
// modal and hashes it into the stored consent record. Changing either language
// and bumping DISCLAIMER_VERSION forces every user to read and agree again.

import { createHash } from "node:crypto"

export const DISCLAIMER_VERSION = 1
export const DISCLAIMER_RECORD_KEY = "dsh-deveco/disclaimer"

export type DisclaimerLocale = "zh" | "en"

export interface DisclaimerSection {
  heading: string
  body: string
}

export interface DisclaimerText {
  title: string
  intro: string
  sections: DisclaimerSection[]
  footer: string
}

export const DISCLAIMER_TEXTS: Record<DisclaimerLocale, DisclaimerText> = {
  zh: {
    title: "DevEco Code for DSH 免责声明",
    intro: "首次启用本插件前，请完整阅读以下内容。只有阅读到底部、勾选同意并点击“同意并启用”，本插件才会启动本地代理、注册 deveco 提供方并开放可选的 OpenAI 兼容 API。",
    sections: [
      {
        heading: "1. 非官方声明",
        body: "本项目是社区开源插件，与华为及其 DevEco Code、DevEco Studio、HarmonyOS 产品不存在隶属、合作、授权或背书关系。“华为”“DevEco”“HarmonyOS”等名称和商标归其各自权利人所有。本项目不包含华为的官方客户端、模型权重或闭源组件。",
      },
      {
        heading: "2. 第三方服务与账号风险",
        body: "插件通过你本人的华为账号，经本机代理访问华为 DevEco Code 服务。该接入方式不是华为官方支持的标准客户端集成，可能违反华为的用户协议、开发者协议或相关服务条款，可能导致账号被限制、暂停或终止，或服务被限流、变更、收费或下线。是否使用本插件由你自行决定并承担全部风险。",
      },
      {
        heading: "3. 无任何担保",
        body: "本项目按“现状”和“现有”基础提供，不附带任何明示或默示担保，包括但不限于适销性、特定用途适用性、不侵权、持续可用、准确性、完整性和安全性。模型输出可能错误、过时、不完整或具有误导性，不应作为医疗、法律、金融、税务或其他专业建议。",
      },
      {
        heading: "4. 责任限制",
        body: "在适用法律允许的最大范围内，维护者、贡献者和原项目作者不对因使用或无法使用本插件而产生的任何直接、间接、偶然、特殊、惩罚性或后果性损害承担责任，包括但不限于数据丢失、账号封禁、费用或额度损失、利润损失、业务中断、第三方索赔或模型输出的使用后果。",
      },
      {
        heading: "5. 用户义务",
        body: "你应遵守所在地法律法规及华为的相关协议，使用本人合法注册的账号，不得转售、共享、出借账号或 API Key，不得绕过计费、配额、访问控制或安全机制，不得利用本插件从事违法、侵权或干扰第三方服务的行为。DevEco 内置模型仅支持中国大陆站点账号，部分模型可能要求完成华为实名认证。",
      },
      {
        heading: "6. 本地安全与数据",
        body: "OAuth 凭据保存在本机上游令牌文件（通常为 ~/.config/opencode/opencode-deveco/jwt.json）；可选的网关 API Key 保存在 DSH 凭据存储中。提示词、图片和模型输出会发送至华为端点。内部代理默认只监听回环地址；如你将网关绑定到非回环地址，必须设置 API Key，并自行采取 TLS、反向代理、访问控制等保护措施。维护者不控制第三方数据处理，也不对其后果负责。",
      },
      {
        heading: "7. 变更与终止",
        body: "维护者可在不事先通知的情况下修改、暂停或停止本项目。免责声明更新后，你需要重新阅读并同意才能继续使用。你可以随时停用或卸载插件来终止使用；已保存的登录凭据不会被自动删除。",
      },
      {
        heading: "8. 同意",
        body: "点击“同意并启用”即表示你已阅读、理解并同意以上全部内容。如不同意，请点击“不同意并停用插件”。",
      },
    ],
    footer: "本免责声明适用于本插件及其全部源代码、构建产物、文档和发布包。",
  },
  en: {
    title: "DevEco Code for DSH Disclaimer",
    intro: "Before enabling this plugin for the first time, read the following in full. The local proxy, the deveco provider route, and the optional OpenAI-compatible API stay off until you scroll to the end, tick the agreement box, and click “Agree and enable”.",
    sections: [
      {
        heading: "1. Unofficial project",
        body: "This is an open-source community plugin. It is not affiliated with, sponsored by, authorized by, or endorsed by Huawei or its DevEco Code, DevEco Studio, or HarmonyOS products. Huawei, DevEco, HarmonyOS, and related names and marks belong to their respective owners. This project includes no Huawei official client, model weights, or closed-source components.",
      },
      {
        heading: "2. Third-party service and account risk",
        body: "The plugin uses your own Huawei account to reach the Huawei DevEco Code service through a local proxy. This is not a standard client integration supported by Huawei and may conflict with Huawei's user, developer, or service terms. Your account could be restricted, suspended, or terminated; the service could be rate-limited, changed, charged for, or discontinued. You decide whether to use the plugin and accept all associated risk.",
      },
      {
        heading: "3. No warranty",
        body: "The project is provided “as is” and “as available”, without any express or implied warranty, including merchantability, fitness for a particular purpose, non-infringement, continued availability, accuracy, completeness, or security. Model output may be wrong, stale, incomplete, or misleading and must not be treated as medical, legal, financial, tax, or other professional advice.",
      },
      {
        heading: "4. Limitation of liability",
        body: "To the maximum extent permitted by applicable law, the maintainer, contributors, and original authors are not liable for any direct, indirect, incidental, special, punitive, or consequential damages arising from using or being unable to use this plugin. This includes lost data, account bans, lost fees or quota, lost profits, business interruption, third-party claims, and consequences of relying on model output.",
      },
      {
        heading: "5. Your responsibilities",
        body: "You must comply with the laws that apply to you and with Huawei's terms. Use only an account that you lawfully own. Do not resell, share, or lend accounts or API keys; do not bypass billing, quotas, access controls, or security mechanisms; and do not use the plugin for unlawful, infringing, or disruptive activity. Built-in DevEco models support mainland-China site accounts only, and some models may require Huawei real-name verification.",
      },
      {
        heading: "6. Local security and data",
        body: "OAuth credentials live in the local upstream token file (usually ~/.config/opencode/opencode-deveco/jwt.json); an optional gateway API key lives in DSH's credential store. Prompts, images, and model output are sent to Huawei endpoints. The internal proxy listens on loopback by default. If you bind the gateway beyond loopback, you must set an API key and provide your own TLS, reverse-proxy, and access controls. The maintainer does not control third-party data processing and is not responsible for its consequences.",
      },
      {
        heading: "7. Changes and termination",
        body: "The maintainer may change, suspend, or discontinue the project without prior notice. If this disclaimer changes, you must read and agree to the new version before continuing to use the plugin. You can stop using the plugin at any time by disabling or removing it; stored login credentials are not deleted automatically.",
      },
      {
        heading: "8. Agreement",
        body: "By clicking “Agree and enable”, you confirm that you have read, understood, and accepted everything above. If you do not agree, click “Decline and disable plugin”.",
      },
    ],
    footer: "This disclaimer applies to the plugin and all of its source code, build artifacts, documentation, and release packages.",
  },
}

export const DISCLAIMER_HASH = createHash("sha256")
  .update(JSON.stringify({ version: DISCLAIMER_VERSION, texts: DISCLAIMER_TEXTS }))
  .digest("hex")
  .slice(0, 16)

export interface DisclaimerState {
  accepted: boolean
  version: number
  hash: string
  acceptedAt?: string
  locale?: DisclaimerLocale
  texts: Record<DisclaimerLocale, DisclaimerText>
}

export interface DisclaimerConsentCheck {
  valid: boolean
  acceptedAt?: string
  locale?: DisclaimerLocale
}

export interface DisclaimerCredentialStore {
  readRecord?(key: string): Promise<unknown>
  modifyRecord?(key: string, mutate: (current: unknown) => Promise<unknown> | unknown): Promise<unknown>
  deleteRecord?(key: string): Promise<void>
}

export interface DisclaimerServiceDependencies {
  getCredentials: () => DisclaimerCredentialStore | undefined
  activateRuntime: () => Promise<void> | void
  disablePlugin: () => Promise<void> | void
  now?: () => Date
  log?: (message: string) => void
}

export interface DisclaimerAcknowledgement {
  /** The text hash the user actually read, from the preceding state read. */
  hash: string
  /** True only after the reader reached the end of the disclaimer. */
  readToEnd: boolean
  /** True only after the explicit agreement checkbox was ticked. */
  acknowledged: boolean
}

export interface DisclaimerService {
  state: () => Promise<DisclaimerState>
  accept: (locale: DisclaimerLocale, confirmation: DisclaimerAcknowledgement) => Promise<DisclaimerState>
  decline: () => Promise<{ disabling: boolean }>
}

/**
 * Read, save, and revoke first-use consent. The grant record is kept in DSH's
 * credential store; it contains no secret, only the disclaimer version, its
 * text hash, the acceptance timestamp, and the locale the user read.
 */
export function createDisclaimerService(deps: DisclaimerServiceDependencies): DisclaimerService {
  const state = async (): Promise<DisclaimerState> => {
    const store = deps.getCredentials()
    let record: unknown
    try {
      record = await store?.readRecord?.(DISCLAIMER_RECORD_KEY)
    } catch {
      record = undefined
    }
    const check = validateDisclaimerRecord(record)
    return {
      accepted: check.valid,
      version: DISCLAIMER_VERSION,
      hash: DISCLAIMER_HASH,
      ...(check.acceptedAt === undefined ? {} : { acceptedAt: check.acceptedAt }),
      ...(check.locale === undefined ? {} : { locale: check.locale }),
      texts: DISCLAIMER_TEXTS,
    }
  }

  return {
    state,
    async accept(locale: DisclaimerLocale, confirmation: DisclaimerAcknowledgement): Promise<DisclaimerState> {
      if (confirmation.readToEnd !== true || confirmation.acknowledged !== true) {
        throw new Error("Read the disclaimer to the end and confirm your agreement before enabling the plugin.")
      }
      if (confirmation.hash !== DISCLAIMER_HASH) {
        throw new Error("The disclaimer has changed. Reload it and read the current version before agreeing.")
      }
      const store = deps.getCredentials()
      if (!store?.modifyRecord) {
        throw new Error("DSH credentials are unavailable, so consent cannot be saved.")
      }
      const verifiedLocale: DisclaimerLocale = locale === "zh" ? "zh" : "en"
      const acceptedAt = (deps.now ?? (() => new Date()))().toISOString()
      await store.modifyRecord(DISCLAIMER_RECORD_KEY, async () => ({
        kind: "grant",
        payload: {
          version: DISCLAIMER_VERSION,
          hash: DISCLAIMER_HASH,
          acceptedAt,
          locale: verifiedLocale,
        },
      }))
      await deps.activateRuntime()
      return state()
    },
    async decline(): Promise<{ disabling: boolean }> {
      // Disabling the bundle tears down this very plugin (and may wait for its
      // resources), so let the HTTP response flush first. The service reports
      // the accepted state truthfully after a decline only until the bundle
      // actually unloads.
      setTimeout(() => {
        Promise.resolve()
          .then(() => deps.disablePlugin())
          .catch((error: unknown) => {
            deps.log?.(`deveco: failed to disable the plugin after declining the disclaimer: ${error instanceof Error ? error.message : String(error)}`)
          })
      }, 50)
      return { disabling: true }
    },
  }
}

/**
 * Validate the durable grant record created by "Agree and enable". A record
 * from an older disclaimer version, or one with a different text hash, is not
 * valid and forces the modal to appear again.
 */
export function validateDisclaimerRecord(record: unknown): DisclaimerConsentCheck {
  if (record === null || typeof record !== "object") return { valid: false }
  const candidate = record as { kind?: unknown; payload?: unknown }
  if (candidate.kind !== "grant" || candidate.payload === null || typeof candidate.payload !== "object") {
    return { valid: false }
  }
  const payload = candidate.payload as Record<string, unknown>
  if (payload.version !== DISCLAIMER_VERSION || payload.hash !== DISCLAIMER_HASH) return { valid: false }
  if (typeof payload.acceptedAt !== "string" || payload.acceptedAt.length === 0) return { valid: false }
  const locale = payload.locale === "zh" || payload.locale === "en" ? payload.locale : undefined
  return { valid: true, acceptedAt: payload.acceptedAt, ...(locale === undefined ? {} : { locale }) }
}
