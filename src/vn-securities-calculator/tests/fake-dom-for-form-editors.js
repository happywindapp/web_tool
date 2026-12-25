// The few DOM features the form renderers use, so a test can type into a grid cell and read back what the form stored.
class FakeElement {
  constructor(tag) { Object.assign(this, { tag, children: [], listeners: {}, dataset: {}, style: {}, className: "", value: "", textContent: "" }); }
  get classList() {
    const names = () => this.className.split(" ").filter(Boolean);
    const toggle = (c, on) => { this.className = [...names().filter(x => x !== c), ...(on ? [c] : [])].join(" "); };
    return { toggle, add: c => toggle(c, true), remove: c => toggle(c, false), contains: c => names().includes(c) };
  }
  set innerHTML(html) { this.children = []; }
  append(...kids) { this.children.push(...kids); }
  add(option) { this.children.push(option); }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  querySelector() { return new FakeElement("div"); }
  focus() {}

  find(test) { return this.children.filter(c => c instanceof FakeElement).flatMap(c => [...(test(c) ? [c] : []), ...c.find(test)]); }
  byTag(tag) { return this.find(e => e.tag === tag); }
  byClass(name) { return this.find(e => e.classList.contains(name))[0]; }
  enter(text) { this.value = text; for (const fn of this.listeners.input || []) fn({ target: this }); }
}

const domGlobals = { createElement: tag => new FakeElement(tag), Option: class { constructor(text, value) { Object.assign(this, { text, value }); } } };

module.exports = { FakeElement, domGlobals };
