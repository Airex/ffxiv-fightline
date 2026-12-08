import {
  Directive,
  ElementRef,
  HostListener,
  Input
} from "@angular/core";
import { Utils, startOffsetConst } from "../core/Utils";


enum WheelOperator {
  INCREASE,
  DECREASE
}

@Directive({
    selector: "[wheelOn]",
    standalone: false
})
export class OffsetWheelDirective {
  private operators: any = {
    [WheelOperator.INCREASE]: (a: string, b: number): string =>
      Utils.formatTime(new Date(Math.max(Math.min(this.handleParse(a).valueOf() + b * 1000, this.getMax()), this.getMin()))),
    [WheelOperator.DECREASE]: (a: string, b: number): string =>
      Utils.formatTime(new Date(Math.max(Math.min(this.handleParse(a).valueOf() - b * 1000, this.getMax()), this.getMin())))
  };

  @Input() min = "0:0";
  @Input() max = "30:0";

  private getMin(): number {
    return this.handleParse(this.min).valueOf() as number;
  }

  private getMax(): number {
    return this.handleParse(this.max).valueOf() as number;
  }

  @HostListener("mousewheel", ["$event"])
  onMouseWheel(event) {
    const nativeValue: string = this.el.nativeElement.value;

    if (event.wheelDelta > 0) {
      (this.el.nativeElement as HTMLInputElement).value = this.handleOperation(
        nativeValue,
        WheelOperator.INCREASE,
        event.ctrlKey ? 60 : (event.shiftKey ? 10 : 1)
      );
    } else {
      (this.el.nativeElement as HTMLInputElement).value = this.handleOperation(
        nativeValue,
        WheelOperator.DECREASE,
        event.ctrlKey ? 60 : (event.shiftKey ? 10 : 1)
      );
    }

    // propagate ngModel changes
    this.el.nativeElement.dispatchEvent(new Event("input"));
    return false;
  }

  handleOperation(value: string, operator: WheelOperator, multi: number): string {
    return this.operators[operator](value, this.getRangeNumber(operator) * multi);

  }

  getRangeNumber(operator: WheelOperator): number {
    if (operator === WheelOperator.INCREASE) {
      return 1;
    } else if (operator === WheelOperator.DECREASE) {
      return 1;
    }
  }

  handleParse(value: string): Date {
    if (value) {
      return Utils.getDateFromOffset(value);
    }
    else {
      return new Date(startOffsetConst);
    }
  }

  constructor(private el: ElementRef) {
    // el.nativeElement.value = this.handleParse(el.nativeElement.value);
    el.nativeElement.step = 1;
  }
}
