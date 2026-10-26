
export default class GrassGUI {
  constructor(options = {}) {
    this.options = {
      title: "Grass",
      width: 320,
      getConfig: null,
      ...options,
    };

    this.controllers = new Map();

    this._injectStyles();
    this._createDOM();

    this._boundOutsideClick = (event) => {
      if (!this.root.contains(event.target)) {
        this._closeDropdowns();
      }
    };

    document.addEventListener(
      "pointerdown",
      this._boundOutsideClick
    );
  }

  // ============================================================
  // DOM
  // ============================================================

  _createDOM() {
    this.root = document.createElement("div");
    this.root.className = "grass-gui";

    this.root.innerHTML = `
      <button
        class="grass-gui-mobile-toggle"
        type="button"
        aria-label="Toggle controls"
      ></button>

      <div class="grass-gui-scroll">

     <div class="grass-gui-header">
  <span>${this.options.title}</span>

  <button
    class="grass-gui-copy-config"
    type="button"
    title="Copy Config"
  >
    <svg viewBox="0 0 24 24">
      <rect x="8" y="8" width="11" height="11" rx="2"/>
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>
    </svg>

    <span>Copy Config</span>
  </button>
</div>

        <div class="grass-gui-content"></div>

      </div>
    `;

    this.content = this.root.querySelector(
      ".grass-gui-content"
    );

    this.mobileToggle = this.root.querySelector(
      ".grass-gui-mobile-toggle"
    );

    this.copyConfigButton = this.root.querySelector(
      ".grass-gui-copy-config"
    );
    
    this.copyConfigButton.addEventListener(
      "click",
      async () => {
        if (!this.options.getConfig) {
          return;
        }
    
        const config = this.options.getConfig();
    
        await navigator.clipboard.writeText(
          JSON.stringify(config, null, 2)
        );
    
        const label =
          this.copyConfigButton.querySelector("span");
    
        label.textContent = "Copied!";
    
        setTimeout(() => {
          label.textContent = "Copy Config";
        }, 1200);
      }
    );

    this.mobileToggle.addEventListener(
      "click",
      () => {
        this.root.classList.toggle(
          "grass-gui-mobile-open"
        );
      }
    );

    document.body.appendChild(this.root);
  }

  // ============================================================
  // Generic ADD
  // ============================================================

  add(
    object,
    property,
    min,
    max,
    step,
    options = {}
  ) {
    const value = object[property];

    // ----------------------------------------------------------
    // Boolean
    // ----------------------------------------------------------

    if (typeof value === "boolean") {
      return this.addBoolean(
        property,
        object,
        options
      );
    }

    // ----------------------------------------------------------
    // Enum / dropdown
    // ----------------------------------------------------------

    if (Array.isArray(min)) {
      return this.addSelect(
        property,
        object,
        min,
        options
      );
    }

    // ----------------------------------------------------------
    // Number
    // ----------------------------------------------------------

    if (
      typeof value === "number" ||
      min !== undefined ||
      max !== undefined
    ) {
      return this.addNumber(
        property,
        object,
        min,
        max,
        step,
        options
      );
    }

    // ----------------------------------------------------------
    // Fallback text
    // ----------------------------------------------------------

    return this.addText(
      property,
      object,
      options
    );
  }

  // ============================================================
  // NUMBER
  // ============================================================

  addNumber(
    property,
    object,
    min = 0,
    max = 1,
    step = 0.01,
    options = {}
  ) {
    const row = this._createRow(
      options.label ?? property
    );

    const slider = document.createElement("input");

    slider.type = "range";
    slider.className = "grass-gui-slider";

    slider.min = min;
    slider.max = max;
    slider.step = step;
    slider.value = object[property];

    const number = document.createElement("input");

    number.type = "number";
    number.className = "grass-gui-number";

    number.min = min;
    number.max = max;
    number.step = step;
    number.value = object[property];

    row.label.appendChild(number);
    row.body.appendChild(slider);

    const controller = this._createController(
      property,
      object,
      row.row
    );

    controller.input = slider;
    controller.numberInput = number;

    const update = (value, emit = true) => {
      let parsed = Number(value);

      if (!Number.isFinite(parsed)) {
        parsed = object[property];
      }

      parsed = Math.max(
        Number(min),
        Math.min(Number(max), parsed)
      );

      object[property] = parsed;

      slider.value = parsed;
      number.value = parsed;

      this._updateSliderFill(
        slider,
        min,
        max,
        parsed
      );

      if (emit) {
        controller._emit(parsed);
      }
    };

    slider.addEventListener("input", () => {
      update(slider.value);
    });

    number.addEventListener("change", () => {
      update(number.value);
    });

    controller.updateDisplay = () => {
      const value = object[property];

      slider.value = value;
      number.value = value;

      this._updateSliderFill(
        slider,
        min,
        max,
        value
      );

      return controller;
    };

    controller.updateDisplay();

    return controller;
  }

  // ============================================================
  // BOOLEAN
  // ============================================================

  addBoolean(
    property,
    object,
    options = {}
  ) {
    const row = this._createRow(
      options.label ?? property,
      true
    );

    const label = document.createElement("label");
    label.className = "grass-gui-switch";

    const input = document.createElement("input");

    input.type = "checkbox";
    input.checked = !!object[property];

    const track = document.createElement("span");
    track.className = "grass-gui-switch-track";

    label.appendChild(input);
    label.appendChild(track);

    row.value.appendChild(label);

    const controller = this._createController(
      property,
      object,
      row.row
    );

    controller.input = input;

    input.addEventListener("change", () => {
      object[property] = input.checked;
      controller._emit(input.checked);
    });

    controller.updateDisplay = () => {
      input.checked = !!object[property];
      return controller;
    };

    return controller;
  }

  // ============================================================
  // COLOR
  // ============================================================

  addColor(
    object,
    property,
    options = {}
  ) {
    const row = this._createRow(
      options.label ?? property,
      true
    );

    const wrapper = document.createElement("div");
    wrapper.className = "grass-gui-color";



    const input = document.createElement("input");

    input.type = "color";
    input.value =
      this._normalizeColor(object[property]);

    wrapper.appendChild(input);

    row.value.appendChild(wrapper);

    const controller = this._createController(
      property,
      object,
      row.row
    );

    controller.input = input;

 

    input.addEventListener("input", () => {
      object[property] = input.value;


      controller._emit(input.value);
    });

    controller.updateDisplay = () => {
      const value = this._normalizeColor(
        object[property]
      );

      input.value = value;

      return controller;
    };

    controller.updateDisplay();

    return controller;
  }

  // ============================================================
  // SELECT
  // ============================================================

  addSelect(
    property,
    object,
    optionsList,
    options = {}
  ) {
    const row = this._createRow(
      options.label ?? property,
      false
    );

    const select = document.createElement(
      "div"
    );

    select.className =
      "grass-gui-select";

    const trigger = document.createElement(
      "button"
    );

    trigger.type = "button";
    trigger.className =
      "grass-gui-select-trigger";

    const label = document.createElement(
      "span"
    );

    const arrow = document.createElement(
      "span"
    );

    arrow.className =
      "grass-gui-select-arrow";

    arrow.innerHTML = `
      <svg viewBox="0 0 24 24">
        <path d="M6 9l6 6 6-6"/>
      </svg>
    `;

    trigger.appendChild(label);
    trigger.appendChild(arrow);

    const dropdown = document.createElement(
      "div"
    );

    dropdown.className =
      "grass-gui-select-dropdown";

    select.appendChild(trigger);
    select.appendChild(dropdown);

    row.body.appendChild(select);

    const controller = this._createController(
      property,
      object,
      row.row
    );

    controller.input = select;

    for (const option of optionsList) {
      const value =
        typeof option === "string"
          ? option
          : option.value;
    
      const displayLabel =
        typeof option === "string"
          ? option
          : option.label;
    
      const button = document.createElement("button");
    
      button.type = "button";
      button.className = "grass-gui-select-option";
      button.dataset.value = value;
      button.textContent = displayLabel;
    
      button.addEventListener("click", () => {
        object[property] = value;
    
        controller.updateDisplay();
    
        controller._emit(value);
    
        select.classList.remove("open");
      });
    
      dropdown.appendChild(button);
    }

    trigger.addEventListener(
      "click",
      (event) => {
        event.stopPropagation();

        this._closeDropdowns(select);

        select.classList.toggle("open");
      }
    );

    controller.updateDisplay = () => {
      const current = object[property];
    
      const currentOption = optionsList.find((option) => {
        const value =
          typeof option === "string"
            ? option
            : option.value;
    
        return value === current;
      });
    
      label.textContent =
        typeof currentOption === "string"
          ? currentOption
          : currentOption?.label ?? current;
    
      dropdown
        .querySelectorAll(".grass-gui-select-option")
        .forEach((button) => {
          button.classList.toggle(
            "active",
            button.dataset.value === current
          );
        });
    
      return controller;
    };

    controller.updateDisplay();

    return controller;
  }

  // ============================================================
  // TEXT
  // ============================================================

  addText(
    property,
    object,
    options = {}
  ) {
    const row = this._createRow(
      options.label ?? property
    );

    const input = document.createElement(
      "input"
    );

    input.type = "text";
    input.className =
      "grass-gui-text";

    input.value =
      object[property] ?? "";

    row.body.appendChild(input);

    const controller = this._createController(
      property,
      object,
      row.row
    );

    controller.input = input;

    input.addEventListener("change", () => {
      object[property] = input.value;

      controller._emit(
        input.value
      );
    });

    controller.updateDisplay = () => {
      input.value =
        object[property] ?? "";

      return controller;
    };

    return controller;
  }

  // ============================================================
  // SECTIONS
  // ============================================================

  addFolder(name, level = 0) {
    const folder = document.createElement("div");
    folder.className = `grass-gui-folder grass-gui-folder-level-${level}`;
  
    const header = document.createElement("button");
    header.type = "button";
    header.className = "grass-gui-folder-header";
    header.innerHTML = `<span>${name}</span><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>`;
  
    const content = document.createElement("div");
    content.className = "grass-gui-folder-content";
  
    folder.appendChild(header);
    folder.appendChild(content);
    this.content.appendChild(folder);
  
    let open = true;
  
    header.addEventListener("click", () => {
      open = !open;
      folder.classList.toggle("closed", !open);
    });
  
    const folderAPI = {
      domElement: content,
  
      add: (object, property, min, max, step, options = {}) => {
        const oldContent = this.content;
        this.content = content;
        const controller = this.add(object, property, min, max, step, options);
        this.content = oldContent;
        return controller;
      },
  
      addColor: (object, property, options = {}) => {
        const oldContent = this.content;
        this.content = content;
        const controller = this.addColor(object, property, options);
        this.content = oldContent;
        return controller;
      },
  
      addBoolean: (property, object, options = {}) => {
        const oldContent = this.content;
        this.content = content;
        const controller = this.addBoolean(property, object, options);
        this.content = oldContent;
        return controller;
      },
  
      addFolder: (name) => {
        const oldContent = this.content;
        this.content = content;
        const folderAPI = this.addFolder(name, level + 1);
        this.content = oldContent;
        return folderAPI;
      },
  
      open: () => {
        folder.classList.remove("closed");
        open = true;
      },
  
      close: () => {
        folder.classList.add("closed");
        open = false;
      }
    };
  
    return folderAPI;
  }

  // ============================================================
  // ROW
  // ============================================================

  _createRow(
    label,
    valueOnRight = false
  ) {
    const row = document.createElement(
      "div"
    );

    row.className =
    valueOnRight
      ? "grass-gui-row"
      : "grass-gui-col"

    const labelElement =
      document.createElement("div");

    labelElement.className =
      "grass-gui-label";

    labelElement.textContent =
      label;

    const body = document.createElement(
      "div"
    );

    body.className =
      valueOnRight
        ? "grass-gui-body grass-gui-body-right"
        : "grass-gui-body";

    row.appendChild(labelElement);
    row.appendChild(body);

    this.content.appendChild(row);

    return {
      row,
      label: labelElement,
      body,
      value: body,
    };
  }

  // ============================================================
  // CONTROLLER
  // ============================================================

  _createController(
    property,
    object,
    row
  ) {
    const controller = {
      property,
      object,

      domElement: row,

      _onChange: null,

      name: (label) => {
        const labelElement = row.querySelector(".grass-gui-label");
      
        if (labelElement) {
          const numberInput =
            labelElement.querySelector(".grass-gui-number");
      
          if (numberInput) {
            // Remove existing text while preserving the number input
            labelElement.childNodes.forEach((node) => {
              if (node !== numberInput) {
                node.remove();
              }
            });
      
            // Add the label text before the number
            labelElement.insertBefore(
              document.createTextNode(label),
              numberInput
            );
          } else {
            labelElement.textContent = label;
          }
        }
      
        return controller;
      },

      onChange: (callback) => {
        controller._onChange =
          callback;

        return controller;
      },

      _emit: (value) => {
        if (controller._onChange) {
          controller._onChange(value);
        }
      },

      updateDisplay: () => {
        return controller;
      },

      hide: () => {
        row.style.display = "none";
        return controller;
      },

      show: () => {
        row.style.display = "";
        return controller;
      },

      disable: () => {
        row.classList.add(
          "grass-gui-disabled"
        );

        row
          .querySelectorAll("input, button")
          .forEach((element) => {
            element.disabled = true;
          });

        return controller;
      },

      enable: () => {
        row.classList.remove(
          "grass-gui-disabled"
        );

        row
          .querySelectorAll("input, button")
          .forEach((element) => {
            element.disabled = false;
          });

        return controller;
      },

      destroy: () => {
        row.remove();
        this.controllers.delete(
          property
        );
      },
    };

    this.controllers.set(
      property,
      controller
    );

    return controller;
  }

  // ============================================================
  // HELPERS
  // ============================================================

  _normalizeColor(value) {
    if (
      typeof value === "string" &&
      value.startsWith("#")
    ) {
      return value;
    }

    if (
      typeof value === "number"
    ) {
      return (
        "#" +
        value
          .toString(16)
          .padStart(6, "0")
      );
    }

    return "#ffffff";
  }

  _updateSliderFill(
    slider,
    min,
    max,
    value
  ) {
    const percent =
      ((value - min) /
        (max - min)) *
      100;

    slider.style.background =
      `linear-gradient(
        to right,
        var(--grass-gui-slider-fill)
        ${percent}%,
        var(--grass-gui-slider-track)
        ${percent}%
      )`;
  }

  _closeDropdowns(except = null) {
    this.root
      .querySelectorAll(
        ".grass-gui-select.open"
      )
      .forEach((select) => {
        if (select !== except) {
          select.classList.remove(
            "open"
          );
        }
      });
  }

  // ============================================================
  // PUBLIC API
  // ============================================================

  open() {
    this.root.classList.add(
      "grass-gui-open"
    );

    return this;
  }

  close() {
    this.root.classList.remove(
      "grass-gui-open"
    );

    return this;
  }

  destroy() {
    document.removeEventListener(
      "pointerdown",
      this._boundOutsideClick
    );

    this.root.remove();

    this.controllers.clear();
  }

  // ============================================================
  // CSS
  // ============================================================

  _injectStyles() {
    if (
      document.getElementById(
        "grass-gui-styles"
      )
    ) {
      return;
    }

    const style =
      document.createElement("style");

    style.id =
      "grass-gui-styles";

    style.textContent = `

      /* ======================================================
         ROOT
         ====================================================== */

      .grass-gui {
        --grass-gui-panel-text:
          rgba(255,255,255,.8);

        --grass-gui-panel-text-strong:
          #f5f8e1;

        --grass-gui-panel-text-muted:
          rgba(255,255,255,.55);

        --grass-gui-border:
          rgba(220,235,185,.16);

        --grass-gui-divider:
          rgba(220,235,185,.1);

        --grass-gui-button:
          rgba(220,235,185,.06);

        --grass-gui-button-hover:
          rgba(220,235,185,.13);

        --grass-gui-button-active:
          rgba(220,235,185,.3);

        --grass-gui-slider-fill:
          #e0e9bd;

        --grass-gui-slider-track:
          rgba(220,235,185,.2);

        --grass-gui-slider-thumb:
          #B9E66F;

        position: fixed;

        top: 70px;
        right: 20px;

        width: ${this.options.width}px;
        max-height:
          calc(100vh - 90px);

        padding: 5px;

        z-index: 99999;

        color:
          var(--grass-gui-panel-text);

        background:
          linear-gradient(
            180deg,
            rgba(35,84,0,.5) 0%,
            rgba(0,0,0,.2) 70%
          );

        backdrop-filter:
          blur(20px);

        -webkit-backdrop-filter:
          blur(20px);

        border:
          1px solid
          var(--grass-gui-border);

        border-radius: 24px;

        box-shadow:
          0 20px 40px
          rgba(0,0,0,.4);

        overflow: hidden;

        font-family:
          'SF Pro Display',
          -apple-system,
          BlinkMacSystemFont,
          "Segoe UI",
          sans-serif;
      }


      /* ======================================================
         SCROLL
         ====================================================== */

      .grass-gui-scroll {
        height: 100%;

        max-height:
          calc(100vh - 90px);

        padding: 10px;

        overflow-y: auto;
        overflow-x: hidden;

        scrollbar-width: thin;

        scrollbar-color:
          rgba(255,255,255,.25)
          transparent;
      }

      .grass-gui-scroll::-webkit-scrollbar {
        width: 5px;
      }

      .grass-gui-scroll::-webkit-scrollbar-track {
        background: transparent;
      }

      .grass-gui-scroll::-webkit-scrollbar-thumb {
        background:
          rgba(255,255,255,.22);

        border-radius: 999px;
      }

      .grass-gui-scroll::-webkit-scrollbar-thumb:hover {
        background:
          rgba(255,255,255,.35);
      }


      /* ======================================================
         HEADER
         ====================================================== */

    .grass-gui-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  padding-bottom: 14px;
  margin-bottom: 16px;

  color:
    var(--grass-gui-panel-text-strong);

  font-size: 28px;
  font-weight: 600;

  border-bottom:
    1px solid
    var(--grass-gui-divider);
}

.grass-gui-copy-config {
  display: flex;
  align-items: center;
  gap: 6px;

  flex-shrink: 0;

  padding: 7px 9px;

  color:
    var(--grass-gui-panel-text);

  background:
    var(--grass-gui-button);

  border:
    1px solid
    var(--grass-gui-border);

  border-radius: 10px;

  font: inherit;
  font-size: 11px;
  font-weight: 500;

  cursor: pointer;

  transition:
    background .2s ease,
    color .2s ease,
    border-color .2s ease,
    transform .15s ease;
}

.grass-gui-copy-config:hover {
  color:
    var(--grass-gui-panel-text-strong);

  background:
    var(--grass-gui-button-hover);

  border-color:
    rgba(220,235,185,.25);
}

.grass-gui-copy-config:active {
  transform: scale(.96);
}

.grass-gui-copy-config svg {
  width: 14px;
  height: 14px;

  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;

  stroke-linecap: round;
  stroke-linejoin: round;
}


      /* ======================================================
         ROW
         ====================================================== */

      .grass-gui-col {
        margin-bottom: 5px;
        padding-bottom:5px;
         border-bottom:1px solid var(--grass-gui-divider)
      }

        .grass-gui-row {
     margin-bottom: 5px;
        padding-bottom:5px;
        display:flex;
        justify-content:space-between;
        border-bottom:1px solid var(--grass-gui-divider)
      }

      .grass-gui-label {
      width:100%;
        display:flex;
        justify-content:space-between;

        color:
          var(--grass-gui-panel-text);

        font-size: 14px;
        font-weight: 400;

        line-height: 1.2;
      }

      .grass-gui-body {
        width: 100%;
      }

      .grass-gui-body-right {
        display: flex;
        align-items: center;
        justify-content: flex-end;
      }


      /* ======================================================
         SLIDER
         ====================================================== */

      .grass-gui-slider {
        width: 100%;
        height: 6px;

        appearance: none;
        -webkit-appearance: none;

        background:
          var(--grass-gui-slider-track);

        border-radius: 3px;

        outline: 0;

        cursor: pointer;
      }

      .grass-gui-slider::-webkit-slider-thumb {
        width: 16px;
        height: 16px;

        appearance: none;
        -webkit-appearance: none;

        background:
          var(--grass-gui-slider-thumb);

        border: 0;
        border-radius: 50%;

        box-shadow:
          0 2px 6px
          rgba(0,0,0,.3);

        cursor: pointer;
      }

      .grass-gui-slider::-moz-range-thumb {
        width: 16px;
        height: 16px;

        background:
          var(--grass-gui-slider-thumb);

        border: 0;
        border-radius: 50%;

        box-shadow:
          0 2px 6px
          rgba(0,0,0,.3);

        cursor: pointer;
      }


      /* ======================================================
         NUMBER
         ====================================================== */

      .grass-gui-number {
  width: 70px;

  margin: 0;
  padding: 0;

  color:
    var(--grass-gui-panel-text-strong);

  background: transparent;

  border: 0;
  outline: 0;

  font-size: 13px;
  font-weight: 700;

  text-align: right;

  font-variant-numeric:
    tabular-nums;
}

      .grass-gui-number::-webkit-inner-spin-button,
      .grass-gui-number::-webkit-outer-spin-button {
        -webkit-appearance: none;
        margin: 0;
      }


      /* ======================================================
         COLOR
         ====================================================== */

      .grass-gui-color {
        display: flex;

        align-items: center;

        gap: 8px;
      }

      .grass-gui-color-preview {
        width: 28px;
        height: 28px;

        border-radius: 8px;

        border:
          1px solid
          rgba(255,255,255,.16);

        box-shadow:
          inset 0 1px 2px
          rgba(0,0,0,.25);
      }

      .grass-gui-color input {
        width: 42px;
        height: 28px;

        padding: 0;

        background: transparent;

        border: 0;

        cursor: pointer;
      }

      .grass-gui-color input::-webkit-color-swatch-wrapper {
        padding: 0;
      }

      .grass-gui-color input::-webkit-color-swatch {
        border:
          1px solid
          rgba(255,255,255,.16);

        border-radius: 8px;
      }


      /* ======================================================
         SELECT
         ====================================================== */

      .grass-gui-select {
        position: relative;
        margin-top:10px;
        margin-bottom:10px;
        width: 100%;
      }

      .grass-gui-select-trigger {
        width: 100%;

        display: flex;
        align-items: center;
        justify-content: space-between;

        padding: 10px 13px;

        color: #fff;

        background:
          var(--grass-gui-button);

        border:
          1px solid
          rgba(220,235,185,.14);

        border-radius: 14px;

        font: inherit;
        font-size: 13px;
        font-weight: 500;

        cursor: pointer;

        transition:
          background .2s ease,
          border-color .2s ease;
      }

      .grass-gui-select-trigger:hover {
        background:
          var(--grass-gui-button-hover);
      }

      .grass-gui-select-arrow svg {
        width: 18px;
        height: 18px;

        fill: none;

        stroke: currentColor;

        stroke-width: 1.8;

        transition:
          transform .2s ease;
      }

      .grass-gui-select.open
      .grass-gui-select-arrow svg {
        transform:
          rotate(180deg);
      }

      .grass-gui-select-dropdown {
        position: absolute;

        top:
          calc(100% + 6px);

        left: 0;
        right: 0;

        z-index: 100000;

        padding: 6px;

        opacity: 0;
        visibility: hidden;

        transform:
          translateY(-5px);

        background:
          rgba(0,0,0,.8);

        backdrop-filter:
          blur(18px);

        border:
          1px solid
          var(--grass-gui-border);

        border-radius: 14px;

        box-shadow:
          0 14px 30px
          rgba(0,0,0,.25),

          inset 0 1px 0
          rgba(255,255,255,.04);

        transition:
          opacity .18s ease,
          transform .18s ease,
          visibility .18s ease;
      }

      .grass-gui-select.open
      .grass-gui-select-dropdown {
        opacity: 1;
        visibility: visible;

        transform:
          translateY(0);
      }

      .grass-gui-select-option {
        width: 100%;

        display: block;

        padding: 9px 11px;

        color: #fff;

        background: transparent;

        border: 0;

        border-radius: 9px;

        font: inherit;

        font-size: 15px;
        font-weight: 500;

        text-align: left;

        cursor: pointer;
      }

      .grass-gui-select-option:hover {
        background:
          var(--grass-gui-button-hover);
      }

      .grass-gui-select-option.active {
        background:
          var(--grass-gui-button-active);
      }


      /* ======================================================
         TOGGLE
         ====================================================== */

      .grass-gui-switch {
        position: relative;

        display: inline-block;

        width: 44px;
        height: 24px;
      }

      .grass-gui-switch input {
        width: 0;
        height: 0;

        opacity: 0;
      }

      .grass-gui-switch-track {
        position: absolute;

        inset: 0;

        background:
          rgba(255,255,255,.2);

        border-radius: 24px;

        cursor: pointer;

        transition:
          .3s;
      }

      .grass-gui-switch-track::before {
        content: "";

        position: absolute;

        left: 3px;
        bottom: 3px;

        width: 18px;
        height: 18px;

        background: #fff;

        border-radius: 50%;

        transition:
          .3s;
      }

      .grass-gui-switch
      input:checked
      + .grass-gui-switch-track {
        background: #fff;
      }

      .grass-gui-switch
      input:checked
      + .grass-gui-switch-track::before {
        transform:
          translateX(20px);

        background:
          #B9E66F;
      }


      /* ======================================================
         TEXT
         ====================================================== */

      .grass-gui-text {
        width: 100%;

        padding: 10px 13px;

        color: #fff;

        background:
          rgba(0,0,0,.22);

        border:
          1px solid
          rgba(220,235,185,.14);

        border-radius: 14px;

        outline: 0;

        font: inherit;
        font-size: 15px;
      }

      .grass-gui-text:focus {
        border-color:
          rgba(185,230,111,.55);

        box-shadow:
          0 0 0 3px
          rgba(185,230,111,.08);
      }

/* ======================================================
   FOLDERS
   ====================================================== */

/* ======================================================
   FOLDERS
   ====================================================== */

.grass-gui-folder {
  margin-bottom: 8px;
}

.grass-gui-folder-header {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  color: var(--grass-gui-panel-text-strong);
  background: rgba(220,235,185,.4);
  border: 1px solid rgba(220,235,185,.12);
  border-radius: 11px;
  font: inherit;
  font-size: 15px;
  font-weight: 650;
  letter-spacing: .9px;
  text-transform: uppercase;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
  transition: background .22s ease, border-color .22s ease, transform .22s ease, color .22s ease;
}

.grass-gui-folder-header:hover {
  background: rgba(220,235,185,.5);
  border-color: rgba(220,235,185,.2);
}

.grass-gui-folder-header:active {
  transform: scale(.99);
}

.grass-gui-folder-header svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  transition: transform .25s cubic-bezier(.22,1,.36,1), opacity .2s ease;
}

.grass-gui-folder.closed .grass-gui-folder-header svg {
  transform: rotate(-90deg);
}

.grass-gui-folder-content {
  max-height: 2000px;

  /*
   * IMPORTANT:
   * Do not use overflow:hidden here.
   * Select dropdowns are absolutely positioned
   * inside this element and need to escape it.
   */
  overflow: visible;

  opacity: 1;
  visibility: visible;

  padding: 15px 5px 5px 10px;

  transition:
    max-height .3s cubic-bezier(.22,1,.36,1),
    opacity .2s ease,
    padding .3s ease,
    visibility 0s linear 0s;
}

.grass-gui-folder.closed .grass-gui-folder-content {
  max-height: 0;

  opacity: 0;
  visibility: hidden;

  padding-top: 0;
  padding-bottom: 0;

  pointer-events: none;

  transition:
    max-height .3s cubic-bezier(.22,1,.36,1),
    opacity .2s ease,
    padding .3s ease,
    visibility 0s linear .3s;
}


/* ======================================================
   NESTED FOLDERS
   ====================================================== */

.grass-gui-folder-level-1 {
  margin: 3px 0;
}

.grass-gui-folder-level-1 .grass-gui-folder-header {
  padding: 7px 9px;
  color: var(--grass-gui-panel-text);
  background: rgba(220,235,185,.3);
  border: 1px solid rgba(220,235,185,.07);
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: .75px;
  text-transform: unset;
}

.grass-gui-folder-level-1 .grass-gui-folder-header::before {
  display: none;
}

.grass-gui-folder-level-1 .grass-gui-folder-header:hover {
  color: var(--grass-gui-panel-text);
  background: rgba(220,235,185,.4);
  border-color: rgba(220,235,185,.11);
}

.grass-gui-folder-level-1 .grass-gui-folder-header svg {
  width: 13px;
  height: 13px;
}

.grass-gui-folder-level-1 .grass-gui-folder-content {
  padding: 7px 4px 2px 8px;
}


/* ======================================================
   DEEP NESTING
   ====================================================== */

.grass-gui-folder-level-2 .grass-gui-folder-header {
  padding: 6px 8px;
  font-size: 9px;
  letter-spacing: .6px;
}

.grass-gui-folder-level-2 .grass-gui-folder-header::before {
  display: none;
}


/* ======================================================
   NESTED FOLDERS
   ====================================================== */

.grass-gui-folder-level-1 {
  margin: 3px 0;
}

.grass-gui-folder-level-1 .grass-gui-folder-header {
  padding: 7px 9px;
  color: var(--grass-gui-panel-text);
  background: rgba(220,235,185,.3);
  border: 1px solid rgba(220,235,185,.07);
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: .75px;
    text-transform: unset;
}

.grass-gui-folder-level-1 .grass-gui-folder-header::before {
  display: none;
}

.grass-gui-folder-level-1 .grass-gui-folder-header:hover {
  color: var(--grass-gui-panel-text);
  background: rgba(220,235,185,.4);
  border-color: rgba(220,235,185,.11);
}

.grass-gui-folder-level-1 .grass-gui-folder-header svg {
  width: 13px;
  height: 13px;
}

.grass-gui-folder-level-1 .grass-gui-folder-content {
  padding: 7px 4px 2px 8px;
}


/* ======================================================
   DEEP NESTING
   ====================================================== */

.grass-gui-folder-level-2 .grass-gui-folder-header {
  padding: 6px 8px;
  font-size: 9px;
  letter-spacing: .6px;
}

.grass-gui-folder-level-2 .grass-gui-folder-header::before {
  display: none;
}

      /* ======================================================
         DISABLED
         ====================================================== */

      .grass-gui-disabled {
        opacity: .45;
        pointer-events: none;
      }


      /* ======================================================
         MOBILE
         ====================================================== */

      .grass-gui-mobile-toggle {
        display: none;
      }

      @media (max-width: 700px) {

        .grass-gui {
          top: auto;
          right: 0;
          bottom: 0;

          width: 100%;

          max-height: 82dvh;

          padding:
            18px 18px
            calc(
              18px +
              env(safe-area-inset-bottom)
            );

          border-radius:
            24px 24px 0 0;

          transform:
            translateY(
              calc(100% - 42px)
            );

          transition:
            transform
            .35s
            cubic-bezier(
              .22,1,.36,1
            );
        }

        .grass-gui-mobile-open {
          transform:
            translateY(0);
        }

        .grass-gui-scroll {
          max-height: none;

          padding: 15px;

          overflow-y: auto;
        }

        .grass-gui-mobile-toggle {
          position: absolute;

          top: 8px;
          left: 50%;

          width: 52px;
          height: 28px;

          display: flex;

          align-items: center;
          justify-content: center;

          padding: 0;

          background: transparent;

          border: 0;

          transform:
            translateX(-50%);

          cursor: pointer;

          z-index: 10;
        }

        .grass-gui-mobile-toggle::before {
          content: "";

          position: absolute;

          width: 42px;
          height: 4px;

          background:
            rgba(245,248,225,.45);

          border-radius: 999px;
        }

        .grass-gui-header {
          padding-top: 24px;

          margin-bottom: 14px;

          font-size: 20px;
        }

        .grass-gui-select-trigger {
          min-height: 46px;
        }

        .grass-gui-select-option {
          min-height: 44px;
        }

        .grass-gui-slider {
          height: 7px;
        }

        .grass-gui-slider::-webkit-slider-thumb {
          width: 20px;
          height: 20px;
        }

        .grass-gui-slider::-moz-range-thumb {
          width: 20px;
          height: 20px;
        }
      }
    `;

    document.head.appendChild(style);
  }
}

