// Exercise only the bundled source template in Blender's unsaved factory scene.
// Never load a game, an imported package or the user's edited skill library.
import { spawnSync } from 'node:child_process'
import { professionTemplates } from '../src/shared/core-skills.ts'
const check = professionTemplates.find((s) => s.name === 'asset-validation').files[0]
const code =
  `
import bpy
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.mesh.primitive_cube_add()
mesh = bpy.context.active_object
mesh.data.materials.append(bpy.data.materials.new('Fixture'))
` +
  check.content +
  `
assert preflight()[mesh.name] == []
mesh.scale[0] = 2
mesh.data.materials.clear()
mesh.data.uv_layers.remove(mesh.data.uv_layers.active)
assert set(preflight()[mesh.name]) == {'Missing material','Unapplied scale','No active UV map'}
print('Core mesh checks passed')
`
const result = spawnSync(
  process.argv[2] || 'blender',
  [
    '--background',
    '--factory-startup',
    '--disable-autoexec',
    '--python-exit-code',
    '1',
    '--python-expr',
    code,
  ],
  { encoding: 'utf8', timeout: 60000, windowsHide: true },
)
console.log(result.stdout)
if (result.status !== 0 || !result.stdout?.includes('Core mesh checks passed')) {
  console.error(result.error?.message || result.stderr || 'Blender check failed')
  process.exitCode = 1
}
