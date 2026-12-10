import { ChangeDetectionStrategy, ChangeDetectorRef, Component, forwardRef, Input } from "@angular/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import { NzInputDirective } from "ng-zorro-antd/input";
import { formatAmount, parseAmount } from "../../helpers/amount";
import { localeFor } from "../../helpers/locale";

/**
 * A field for a whole number such as damage or HP that takes `300k`, `1.5k` and `120,000`
 * as well as plain digits (see parseAmount). The model gets the number as it is typed,
 * or null when the field is empty; a text that is not a number leaves the model as it was
 * and marks the field. On leaving the field the number is written out in full.
 */
@Component({
  selector: "amount-input",
  template: `<input
    nz-input
    type="text"
    inputmode="decimal"
    autocomplete="off"
    [nzSize]="size"
    [nzStatus]="invalid ? 'error' : ''"
    [id]="inputId"
    [placeholder]="placeholder"
    [attr.aria-label]="ariaLabel || null"
    [attr.aria-invalid]="invalid || null"
    [disabled]="disabled"
    [value]="text"
    (input)="onInput($any($event.target).value)"
    (blur)="onBlur()"
    (keydown.enter)="onBlur()"
  />`,
  styles: [":host { display: inline-block; } input { width: 100%; }"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AmountInputComponent), multi: true }],
  imports: [NzInputDirective],
})
export class AmountInputComponent implements ControlValueAccessor {
  @Input() inputId = "";
  @Input() placeholder = "";
  @Input() ariaLabel = "";
  @Input() size: "default" | "small" | "large" = "default";
  @Input() min: number | null = 0;
  @Input() max: number | null = null;

  text = "";
  invalid = false;
  disabled = false;
  private value: number | null = null;
  private onChange: (value: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  constructor(private translate: TranslateService, private cdr: ChangeDetectorRef) {}

  writeValue(value: number | null | undefined | ""): void {
    this.value = typeof value === "number" && !Number.isNaN(value) ? value : null;
    this.text = this.format(this.value);
    this.invalid = false;
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled = disabled;
    this.cdr.markForCheck();
  }

  onInput(text: string): void {
    this.text = text;
    const parsed = parseAmount(text);
    this.invalid = parsed !== null && Number.isNaN(parsed);
    if (!this.invalid) {
      this.set(parsed === null ? null : this.clamp(parsed));
    }
  }

  onBlur(): void {
    if (!this.invalid) {
      this.text = this.format(this.value);
    }
    this.onTouched();
    this.cdr.markForCheck();
  }

  private set(value: number | null): void {
    if (value !== this.value) {
      this.value = value;
      this.onChange(value);
    }
  }

  private clamp(value: number): number {
    return Math.min(this.max ?? Infinity, Math.max(this.min ?? -Infinity, value));
  }

  private format(value: number | null): string {
    return formatAmount(value, localeFor(this.translate.getCurrentLang()));
  }
}
