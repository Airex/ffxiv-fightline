import { Component, OnInit, OnDestroy, Input, Output, EventEmitter, ChangeDetectionStrategy } from "@angular/core";
import { UntypedFormControl, UntypedFormGroup, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { Subject, Subscription } from "rxjs";
import { debounceTime } from "rxjs/operators";


import { ITableOptions, ITableOptionSettings } from "../../core/ExportModels";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "../../helpers/popoverToggle.directive";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzRowDirective, NzColDirective } from "ng-zorro-antd/grid";
import { NzFormDirective, NzFormItemComponent, NzFormLabelComponent, NzFormControlComponent } from "ng-zorro-antd/form";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { NzSliderComponent } from "ng-zorro-antd/slider";
import { NzTagComponent } from "ng-zorro-antd/tag";
import { NzRadioComponent, NzRadioGroupComponent } from "ng-zorro-antd/radio";
import { TranslatePipe } from "@ngx-translate/core";

@Component({
    selector: "tableviewoptions",
    templateUrl: "./tableviewoptions.component.html",
    styleUrls: ["./tableviewoptions.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzIconDirective, NzRowDirective, NzColDirective, FormsModule, NzFormDirective, ReactiveFormsModule, NzFormItemComponent, NzFormLabelComponent, NzTooltipDirective, NzFormControlComponent, NzSwitchComponent, NzSliderComponent, NzTagComponent, NzRadioGroupComponent, NzRadioComponent, TranslatePipe]
})
export class TableViewOptionsComponent implements OnInit, OnDestroy {


  form: UntypedFormGroup;
  options: ITableOptions = {};
  private settingsInternal: ITableOptionSettings;
  subject = new Subject();
  subscription: Subscription;

  get settings(): ITableOptionSettings {
    return this.settingsInternal;
  }

  @Input() set settings(value: ITableOptionSettings) {
    this.settingsInternal = value;
    this.options = this.settingsInternal?.reduce((acc, s) => { acc[s.name] = s.initialValue ?? s.defaultValue; return acc; }, {});
    this.createForm(this.settingsInternal);
  }

  @Output() changed: EventEmitter<ITableOptions> = new EventEmitter<ITableOptions>();

  private createForm(opts: ITableOptionSettings) {
    const groups = {};

    if (opts) {
      for (const d of opts) {
        const value = d.initialValue ?? d.defaultValue;
        groups[d.name] = new UntypedFormControl(value);
      }
    }

    this.form = new UntypedFormGroup(groups);
  }

  public constructor() {

  }

  ngOnInit(): void {
    this.subscription = this.subject.pipe(
      debounceTime(400)
    ).subscribe(value => {
      this.changed.emit(value);
    });
  }
  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  changeTagOptions(setting) {
    const opts = setting.options.items
      .filter(s => s.checked)
      .map(s => s.id);
    this.change(setting.name, opts);
  }

  change(name, value) {
    this.options[name] = value;

    const change = this.settingsInternal.find(s => s.name === name)?.onChange;
    if (change) {
      change(value);
    }

    this.subject.next(this.options);
  }
}
