import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("usePortalFeature never grows beyond the Round 2 baseline",()=>{
 const source=readFileSync(new URL("../src/features/usePortalFeature.tsx",import.meta.url),"utf8");
 assert.ok(source.trimEnd().split("\n").length<=237,"The legacy hook may only shrink.");
 assert.ok(Buffer.byteLength(source)<=6085,"The legacy hook may only shrink.");
 for(const path of ["missions/MissionsScreen.tsx","characters/CharactersScreen.tsx"]){
  assert.doesNotMatch(readFileSync(new URL("../src/features/"+path,import.meta.url),"utf8"),/usePortalFeature/);
 }
});
