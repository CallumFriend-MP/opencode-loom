let demoCiPrompt = desktopText["pr.fixCiPrompt"]
;(() => {
  function showPrompt() {
    const card = document.getElementById("prompt-sample")
    const values = { branch: "feat/flag-cache", count: "1" }
    function preview() {
      document.querySelector("[data-expanded-prompt]").textContent = demoCiPrompt.replace(
        /\{\{\s*(branch|count)\s*\}\}/g,
        (_, key) => values[key],
      )
      card.querySelector("[data-reset]").hidden = card.querySelector("[data-customized]").hidden =
        demoCiPrompt === desktopText["pr.fixCiPrompt"]
    }
    function edit(event) {
      const dialog = desktopPreview.open(event.currentTarget, {
        title: "Edit prompt: Fix CI",
        size: "large",
        fit: false,
        body: `<div class="wts-prompt-editor"><p class="wts-prompt-note">Pull request › Checks › Fix CI.</p><textarea rows="10" autofocus class="wts-prompt-input" aria-label="Fix CI">${desktopPreview.escape(demoCiPrompt)}</textarea><p class="wts-prompt-note">Filled in when sent: {{count}}, {{branch}}. ${desktopPreview.escape(desktopText["prompts.context"])}</p></div>`,
        footer:
          desktopPreview.button("Reset to default", "ghost", "data-default") +
          '<span class="sp"></span>' +
          desktopPreview.button("Cancel", "ghost", "data-dialog-dismiss") +
          desktopPreview.button("Save", "submit", "data-save"),
      })
      const input = dialog.querySelector("textarea")
      dialog.querySelector("[data-default]").onclick = () => {
        input.value = desktopText["pr.fixCiPrompt"]
      }
      dialog.querySelector("[data-save]").onclick = () => {
        demoCiPrompt = input.value.trim() || desktopText["pr.fixCiPrompt"]
        preview()
        dialog.close()
      }
    }
    card.querySelector("[data-edit]").onclick = edit
    document.querySelector("[data-prompt-shortcut]").onclick = edit
    card.querySelector("[data-reset]").onclick = (e) =>
      desktopPreview.confirm(e.currentTarget, {
        title: "Reset “Fix CI” to the default?",
        description: desktopText["prompts.resetDescription"],
        label: "Reset",
        onConfirm() {
          demoCiPrompt = desktopText["pr.fixCiPrompt"]
          preview()
        },
      })
    preview()
  }

  showPrompt()
})()
