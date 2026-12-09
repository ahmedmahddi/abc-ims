import { describe, expect, it } from "vitest";
import { evaluate, references, FormulaError } from "@/core/formula";

describe("formula engine", () => {
  it("reproduces the MMQ-QSE-002 C1 product and priority cut-offs", () => {
    const s = { G: 4, P: 3, M: 4 };
    const c1 = evaluate("(M*0.2)*(P*0.3)*(G*0.5)*100", s) as number;
    expect(c1).toBeCloseTo(144);
    expect(evaluate("IF(C1<=12,3,IF(C1<=36,2,IF(C1>36,1)))", { C1: c1 })).toBe(1);
    expect(evaluate("IF(C1<=12,3,IF(C1<=36,2,IF(C1>36,1)))", { C1: 36 })).toBe(2);
    expect(evaluate("IF(C1<=12,3,IF(C1<=36,2,IF(C1>36,1)))", { C1: 12 })).toBe(3);
  });

  it("treats blanks as 0 like Excel", () => {
    expect(evaluate("(M*0.2)*(P*0.3)*(G*0.5)*100", { G: null, P: "", M: undefined })).toBe(0);
  });

  it("parses numeric strings from choice cells and decimal commas", () => {
    expect(evaluate("SUM(a,b,c)/125", { a: "25", b: "15", c: "12,5" })).toBeCloseTo(52.5 / 125);
  });

  it("respects precedence and comparison operators", () => {
    expect(evaluate("1+2*3", {})).toBe(7);
    expect(evaluate("(1+2)*3", {})).toBe(9);
    expect(evaluate("-2*3+10", {})).toBe(4);
    expect(evaluate("IF(a<>\"\",1,0)", { a: "x" })).toBe(1);
    expect(evaluate("a & \"%\"", { a: 5 })).toBe("5%");
  });

  it("rejects unknown names and functions instead of evaluating arbitrary code", () => {
    expect(() => evaluate("process", {})).toThrow(FormulaError);
    expect(() => evaluate("constructor", {})).toThrow(FormulaError);
    expect(() => evaluate("toString", {})).toThrow(FormulaError);
    expect(() => evaluate("constructor(1)", {})).toThrow(FormulaError);
    expect(() => evaluate("1/0", {})).toThrow("#DIV/0!");
  });

  it("lists references", () => {
    expect(references("IF(C1<=12,3,SUM(G,P))").sort()).toEqual(["C1", "G", "P"]);
  });
});
