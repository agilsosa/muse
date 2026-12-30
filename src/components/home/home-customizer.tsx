import { Dialog } from "@base-ui/react/dialog";
import {
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  DownloadSimple,
  Eye,
  EyeSlash,
  Layout,
  Palette,
  SlidersHorizontal,
  X,
} from "@phosphor-icons/react";
import { useState } from "react";
import {
  accents,
  backdropStyles,
  cardStyles,
  colorModes,
  exportPreferencesJson,
  glowIntensities,
  gridDensities,
  heroStyles,
  homeSectionLabels,
  importPreferencesJson,
  radiusStyles,
  resetPreferences,
  surfaces,
  themePresets,
  usePreferences,
  type HomeSectionId,
} from "../../lib/preferences";
import { IconButton } from "../ui";

type CustomizerTab = "theme" | "style" | "layout";

export function HomeCustomizer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { preferences, updatePreferences } = usePreferences();
  const [tab, setTab] = useState<CustomizerTab>("theme");
  const [copied, setCopied] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importDraft, setImportDraft] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  function toggleSection(id: HomeSectionId) {
    const next = preferences.homeSections.map((section) =>
      section.id === id ? { ...section, visible: !section.visible } : section,
    );
    updatePreferences({ homeSections: next });
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= preferences.homeSections.length) return;
    const next = [...preferences.homeSections];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    updatePreferences({ homeSections: next });
  }

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(exportPreferencesJson());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback: open import box prefilled so user can copy manually
      setImportDraft(exportPreferencesJson());
      setImportOpen(true);
    }
  }

  function handleImportJson() {
    const result = importPreferencesJson(importDraft);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setImportError(null);
    setImportDraft("");
    setImportOpen(false);
  }

  const tabs: { id: CustomizerTab; label: string; icon: typeof Palette }[] = [
    { id: "theme", label: "Theme", icon: Palette },
    { id: "style", label: "Style", icon: SlidersHorizontal },
    { id: "layout", label: "Layout", icon: Layout },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/35 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-y-3 right-3 z-50 flex w-[min(400px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[var(--radius-card)] border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] transition-[opacity,transform] duration-200 data-ending-style:translate-x-4 data-ending-style:opacity-0 data-starting-style:translate-x-4 data-starting-style:opacity-0 motion-reduce:transition-none">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-subtle px-5 py-4">
            <div>
              <Dialog.Title className="text-[15px] font-semibold tracking-[-0.015em] text-primary">
                Studio Customizer
              </Dialog.Title>
              <Dialog.Description className="text-[12px] text-secondary">
                Changes preview live on your Home page
              </Dialog.Description>
            </div>
            <IconButton size="sm" onClick={onClose} aria-label="Close customizer">
              <X size={16} aria-hidden />
            </IconButton>
          </div>

          {/* Tab Bar */}
          <div className="grid grid-cols-3 gap-1 border-b border-subtle bg-surface/60 p-1.5">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-xl text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    active
                      ? "bg-accent text-accent-fg"
                      : "text-secondary hover:bg-hover hover:text-primary"
                  }`}
                >
                  <Icon size={14} aria-hidden />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Scrollable Controls */}
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
            {tab === "theme" && (
              <>
                {/* 1-Click Presets */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Presets</h3>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {themePresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => updatePreferences(preset.patch)}
                        className="group flex flex-col items-start rounded-xl border border-subtle bg-surface p-3 text-left transition-colors duration-150 hover:border-strong hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <div className="flex w-full items-center justify-between">
                          <span
                            className="flex h-6 w-12 items-center justify-end rounded-full border border-white/15 px-1.5"
                            style={{ backgroundColor: preset.previewBg }}
                          >
                            <span
                              className="size-3 rounded-full"
                              style={{ backgroundColor: preset.previewAccent }}
                            />
                          </span>
                        </div>
                        <span className="mt-2 text-[13px] font-semibold text-primary">
                          {preset.label}
                        </span>
                        <span className="text-[11px] text-muted">{preset.tagline}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Mode */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Color mode</h3>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {colorModes.map((mode) => {
                      const active = preferences.mode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => updatePreferences({ mode: mode.id })}
                          className={`h-8 rounded-lg border text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent text-accent-fg"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          {mode.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Surface Palette */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Canvas surface</h3>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {surfaces.map((surface) => {
                      const active = preferences.surface === surface.id;
                      return (
                        <button
                          key={surface.id}
                          type="button"
                          onClick={() => updatePreferences({ surface: surface.id })}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent-subtle text-primary"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          <div>
                            <p className="text-[13px] font-semibold text-primary">
                              {surface.label}
                            </p>
                            <p className="text-[11px] text-muted">{surface.description}</p>
                          </div>
                          {active && <Check size={15} className="text-accent" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Swatches + Custom Color */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Accent color</h3>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {accents
                      .filter((a) => a.id !== "custom")
                      .map((item) => {
                        const active = preferences.accent === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => updatePreferences({ accent: item.id })}
                            title={item.label}
                            aria-label={item.label}
                            aria-pressed={active}
                            className={`grid size-8 place-items-center rounded-full border-2 transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                              active ? "border-primary scale-105" : "border-transparent"
                            }`}
                            style={{ backgroundColor: item.swatch }}
                          >
                            {active && (
                              <Check
                                size={13}
                                weight="bold"
                                className={item.id === "mono" ? "text-black" : "text-white"}
                                aria-hidden
                              />
                            )}
                          </button>
                        );
                      })}
                  </div>

                  {/* Custom Hex Picker */}
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-subtle bg-surface px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="color"
                        aria-label="Pick custom accent color"
                        value={preferences.customAccentHex}
                        onChange={(event) =>
                          updatePreferences({
                            accent: "custom",
                            customAccentHex: event.target.value,
                          })
                        }
                        className="size-7 cursor-pointer rounded-md border border-subtle bg-transparent p-0"
                      />
                      <div>
                        <p className="text-[12px] font-semibold text-primary">Custom accent</p>
                        <p className="text-[11px] uppercase tabular-nums text-muted">
                          {preferences.customAccentHex}
                        </p>
                      </div>
                    </div>
                    {preferences.accent === "custom" && (
                      <span className="rounded-full bg-accent-subtle px-2 py-0.5 text-[11px] font-semibold text-accent">
                        Active
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === "style" && (
              <>
                {/* Ambient Backdrop */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Hero atmosphere</h3>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {backdropStyles.map((item) => {
                      const active = preferences.backdrop === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePreferences({ backdrop: item.id })}
                          className={`rounded-xl border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent-subtle text-primary"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          <p className="text-[12px] font-semibold text-primary">{item.label}</p>
                          <p className="mt-0.5 text-[11px] text-muted">{item.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Glow Intensity */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Ambient glow</h3>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {glowIntensities.map((item) => {
                      const active = preferences.glowIntensity === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePreferences({ glowIntensity: item.id })}
                          className={`h-8 rounded-lg border text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent text-accent-fg"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Corner Radius Style */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Corner geometry</h3>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {radiusStyles.map((item) => {
                      const active = preferences.radiusStyle === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePreferences({ radiusStyle: item.id })}
                          className={`rounded-lg border px-2.5 py-2 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent text-accent-fg"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          <span className="text-[12px] font-semibold">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Card Style */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Video cards</h3>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {cardStyles.map((item) => {
                      const active = preferences.cardStyle === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePreferences({ cardStyle: item.id })}
                          className={`rounded-lg border px-2.5 py-2 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent text-accent-fg"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          <span className="text-[12px] font-semibold">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Grid Density */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Grid density</h3>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {gridDensities.map((item) => {
                      const active = preferences.gridDensity === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePreferences({ gridDensity: item.id })}
                          className={`rounded-lg border px-2 py-2 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent text-accent-fg"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          <p className="text-[12px] font-semibold">{item.label}</p>
                          <p className={`text-[10px] ${active ? "opacity-80" : "text-muted"}`}>
                            {item.cols}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {tab === "layout" && (
              <>
                {/* Hero Mode */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">Hero style</h3>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {heroStyles.map((item) => {
                      const active = preferences.heroStyle === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePreferences({ heroStyle: item.id })}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            active
                              ? "border-accent bg-accent-subtle text-primary"
                              : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          <div>
                            <p className="text-[13px] font-semibold text-primary">{item.label}</p>
                            <p className="text-[11px] text-muted">{item.description}</p>
                          </div>
                          {active && <Check size={15} className="shrink-0 text-accent" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Hero Headline */}
                <div>
                  <label
                    htmlFor="custom-hero-headline"
                    className="block text-[12px] font-semibold text-secondary"
                  >
                    Custom hero title
                  </label>
                  <input
                    id="custom-hero-headline"
                    type="text"
                    maxLength={80}
                    value={preferences.heroHeadline}
                    onChange={(event) => updatePreferences({ heroHeadline: event.target.value })}
                    placeholder="Your stage, tuned to you"
                    className="mt-2 h-9 w-full rounded-xl border border-strong bg-surface px-3 text-[13px] text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>

                {/* Section Order & Visibility */}
                <div>
                  <h3 className="text-[12px] font-semibold text-secondary">
                    Home sections & order
                  </h3>
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {preferences.homeSections.map((section, idx) => (
                      <li
                        key={section.id}
                        className="flex items-center justify-between rounded-xl border border-subtle bg-surface px-3 py-2"
                      >
                        <span
                          className={`text-[13px] font-medium ${
                            section.visible ? "text-primary" : "text-muted line-through"
                          }`}
                        >
                          {homeSectionLabels[section.id]}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveSection(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move ${homeSectionLabels[section.id]} up`}
                            className="grid size-7 place-items-center rounded-lg text-secondary hover:bg-hover hover:text-primary disabled:opacity-30"
                          >
                            <ArrowUp size={14} aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSection(idx, 1)}
                            disabled={idx === preferences.homeSections.length - 1}
                            aria-label={`Move ${homeSectionLabels[section.id]} down`}
                            className="grid size-7 place-items-center rounded-lg text-secondary hover:bg-hover hover:text-primary disabled:opacity-30"
                          >
                            <ArrowDown size={14} aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSection(section.id)}
                            aria-label={
                              section.visible
                                ? `Hide ${homeSectionLabels[section.id]}`
                                : `Show ${homeSectionLabels[section.id]}`
                            }
                            className={`grid size-7 place-items-center rounded-lg transition-colors ${
                              section.visible
                                ? "text-primary hover:bg-hover"
                                : "text-muted hover:bg-hover hover:text-primary"
                            }`}
                          >
                            {section.visible ? (
                              <Eye size={15} aria-hidden />
                            ) : (
                              <EyeSlash size={15} aria-hidden />
                            )}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Export / Import */}
                <div className="border-t border-subtle pt-4">
                  <h3 className="text-[12px] font-semibold text-secondary">Share setup</h3>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-subtle bg-surface px-3 text-[12px] font-semibold text-primary hover:bg-hover"
                    >
                      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                      {copied ? "Copied JSON" : "Copy config"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImportOpen((prev) => !prev);
                        setImportError(null);
                      }}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-subtle bg-surface px-3 text-[12px] font-semibold text-primary hover:bg-hover"
                    >
                      <DownloadSimple size={14} aria-hidden />
                      Import
                    </button>
                  </div>

                  {importOpen && (
                    <div className="mt-2.5 space-y-2">
                      <textarea
                        rows={4}
                        value={importDraft}
                        onChange={(event) => setImportDraft(event.target.value)}
                        placeholder="Paste Muse theme JSON here…"
                        className="w-full rounded-xl border border-strong bg-surface p-2.5 font-mono text-[11px] text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      />
                      {importError && <p className="text-[11px] text-danger">{importError}</p>}
                      <button
                        type="button"
                        onClick={handleImportJson}
                        className="h-8 w-full rounded-lg bg-accent text-[12px] font-semibold text-accent-fg hover:bg-accent-hover"
                      >
                        Apply imported config
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-subtle bg-surface/60 px-5 py-3">
            <button
              type="button"
              onClick={resetPreferences}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-secondary hover:text-primary"
            >
              <ArrowCounterClockwise size={14} aria-hidden />
              Reset defaults
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-full bg-accent px-4 text-[12px] font-semibold text-accent-fg hover:bg-accent-hover"
            >
              Done
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
