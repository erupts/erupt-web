import {Stage} from "./ai-dev.service";
import {stageTone, Step, stepOf, stepState, StepState} from "./ai-dev.util";

describe("ai-dev.util", () => {

    it("stageTone colors every stage", () => {
        expect(stageTone(Stage.REVIEW)).toBe("violet");
        expect(stageTone(Stage.QUEUED)).toBe("amber");
        expect(stageTone(Stage.RUNNING)).toBe("amber");
        expect(stageTone(Stage.VERIFYING)).toBe("amber");
        expect(stageTone(Stage.ACCEPTANCE)).toBe("blue");
        expect(stageTone(Stage.DELIVERED)).toBe("green");
        expect(stageTone(Stage.FAILED)).toBe("red");
        // anything unknown falls back to gray
        expect(stageTone(Stage.DRAFT)).toBe("gray");
        expect(stageTone(Stage.CANCELLED)).toBe("gray");
    });

    it("stepOf places every stage in its step", () => {
        expect(stepOf(Stage.DRAFT)).toBe<Step>("define");
        expect(stepOf(Stage.REVIEW)).toBe<Step>("review");
        expect(stepOf(Stage.QUEUED)).toBe<Step>("run");
        expect(stepOf(Stage.RUNNING)).toBe<Step>("run");
        expect(stepOf(Stage.VERIFYING)).toBe<Step>("run");
        expect(stepOf(Stage.FAILED)).toBe<Step>("run");
        expect(stepOf(Stage.ACCEPTANCE)).toBe<Step>("deliver");
        expect(stepOf(Stage.DELIVERED)).toBe<Step>("deliver");
        // anything unknown is still being defined
        expect(stepOf(Stage.CANCELLED)).toBe<Step>("define");
    });

    it("stepState walks the steps the requirement got through", () => {
        // a draft sits in the first step, later steps have not started
        expect(stepState(Stage.DRAFT, "define")).toBe<StepState>("current");
        expect(stepState(Stage.DRAFT, "review")).toBe<StepState>("todo");
        expect(stepState(Stage.DRAFT, "run")).toBe<StepState>("todo");
        expect(stepState(Stage.DRAFT, "deliver")).toBe<StepState>("todo");
        // a requirement under review is past the first step
        expect(stepState(Stage.REVIEW, "define")).toBe<StepState>("done");
        expect(stepState(Stage.REVIEW, "review")).toBe<StepState>("current");
        expect(stepState(Stage.REVIEW, "run")).toBe<StepState>("todo");
        // while the agents run, the run step is current
        expect(stepState(Stage.RUNNING, "define")).toBe<StepState>("done");
        expect(stepState(Stage.RUNNING, "run")).toBe<StepState>("current");
        expect(stepState(Stage.RUNNING, "deliver")).toBe<StepState>("todo");
        // a failed or cancelled run failed its step, it did not stop before it
        expect(stepState(Stage.FAILED, "run")).toBe<StepState>("failed");
        expect(stepState(Stage.CANCELLED, "define")).toBe<StepState>("failed");
        // delivery means every step is done
        expect(stepState(Stage.DELIVERED, "define")).toBe<StepState>("done");
        expect(stepState(Stage.DELIVERED, "run")).toBe<StepState>("done");
        expect(stepState(Stage.DELIVERED, "deliver")).toBe<StepState>("done");
    });

});
