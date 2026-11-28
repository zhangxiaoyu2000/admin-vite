import Notify from "@@/components/Notify/index.vue"
import { shallowMount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"

describe("notify", () => {
  it("正常渲染", () => {
    setActivePinia(createPinia())
    const wrapper = shallowMount(Notify)
    expect(wrapper.classes("notify")).toBe(true)
  })
})
