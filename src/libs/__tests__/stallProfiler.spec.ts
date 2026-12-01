import { hotFunctions, CpuProfile } from "../stallProfiler";

const node = (id: number, functionName: string, url = "", lineNumber = 0) => ({
  id,
  callFrame: { functionName, url, lineNumber, columnNumber: 0 }
});

describe("hotFunctions", () => {
  it("soma o tempo próprio por função e ordena do mais pesado", () => {
    const profile: CpuProfile = {
      nodes: [
        node(1, "(root)"),
        node(2, "heavy", "file:///app/dist/services/Foo.js", 9),
        node(3, "light", "file:///app/node_modules/pkg/index.js", 0),
        node(4, "heavy", "file:///app/dist/services/Foo.js", 9)
      ],
      // tempo da amostra i = timeDeltas[i + 1]
      samples: [2, 2, 3, 4, 2],
      timeDeltas: [0, 1000, 1000, 1000, 1000, 0],
      startTime: 0,
      endTime: 5000
    };
    const hot = hotFunctions(profile);
    expect(hot[0]).toMatchObject({ name: "heavy", where: "dist/services/Foo.js:10", selfMs: 3, percent: 75 });
    expect(hot[1]).toMatchObject({ name: "light", where: "node_modules/pkg/index.js:1", selfMs: 1, percent: 25 });
  });

  it("perfil vazio não quebra", () => {
    expect(hotFunctions({ nodes: [], startTime: 0, endTime: 0 })).toEqual([]);
  });
});
