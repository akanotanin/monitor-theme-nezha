import i18n from "i18next"
import { initReactI18next } from "react-i18next"

import deTranslation from "./locales/de/translation.json"
import enTranslation from "./locales/en/translation.json"
import esTranslation from "./locales/es/translation.json"
import ruTranslation from "./locales/ru/translation.json"
import taTranslation from "./locales/ta/translation.json"
import zhCNTranslation from "./locales/zh-CN/translation.json"
import zhTWTranslation from "./locales/zh-TW/translation.json"

const resources = {
  "en-US": {
    translation: enTranslation,
  },
  "zh-CN": {
    translation: zhCNTranslation,
  },
  "zh-TW": {
    translation: zhTWTranslation,
  },
  "de-DE": {
    translation: deTranslation,
  },
  "es-ES": {
    translation: esTranslation,
  },
  "ru-RU": {
    translation: ruTranslation,
  },
  "ta-IN": {
    translation: taTranslation,
  },
}

const getStoredLanguage = () => {
  try {
    return localStorage.getItem("language") || "zh-CN"
  } catch {
    return "zh-CN"
  }
}

i18n.use(initReactI18next).init({
  resources,
  lng: getStoredLanguage(), // 使用localStorage中存储的语言或默认值
  fallbackLng: "en-US", // 当前语言的翻译没有找到时，使用的备选语言
  interpolation: {
    escapeValue: false, // react已经安全地转义
  },
})

const syncDocumentLanguage = (lng) => {
  // i18next 用 zh-CN / ta-IN，而 <html lang> 要 BCP-47；这里已经是了，直接写
  document.documentElement.lang = lng
}

syncDocumentLanguage(i18n.language)

// 添加语言改变时的处理函数
i18n.on("languageChanged", (lng) => {
  try {
    localStorage.setItem("language", lng)
  } catch {
    // 隐私模式 / 禁用存储：语言只在本页生效
  }
  syncDocumentLanguage(lng)
})

export default i18n
