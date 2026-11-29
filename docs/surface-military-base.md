# Surface Run — the Military Base (district version 3)

Task studio-surface-military-base-20261128-204709-01. The district's first main point of interest: **one fenced Military Base per
newly realized Surface district**, reached by an access road off one side of the city. It gives the player a reason to explore and a haul
to extract: armored soldier zombies, three base-only weapons and wheeled ammo crates rolled out to the truck and home to the train.

This file is the lead's contract for the lanes; each lane documents its own module in place.

## Versions — what is new and what stays exact

- The **host** station's Surface record (`surface.run`, `SURFACE_VERSION` 2: its lift / connector access) is unchanged. Nothing is added
  to a host world.
- A district has its own **district version** (`surface.district` on the district memory, `SURFACE_DISTRICT_VERSION` 3), stamped by
  `Game.generateSection` the first time the district is generated (realized). `districtVersionFor(hostVersion, districtMem)`:
  - a valid record wins: a realized district keeps its version;
  - a district memory without a record (realized before this build) keeps the host-derived version, so its world, loot, stock, rosters,
    cargo and saved items regenerate exactly as recorded;
  - no district memory (never realized, including an older v2 host whose district was never entered) gets version 3. A version-1 host's
    district stays version 1.
- `SectionGenContext.districtVersion` carries it to the generator. Absent means the old rule, so every direct generator call and every
  pinned v1 / v2 fixture is byte-identical.
- `surfaceFeatures(v).militaryBase` gates every structural change below.

## Shape — a larger, irregular district (lane GEN)

- The v2 frame (same forks, same streets, blocks, checkpoint, tent, truck and depot) grows on **one side**. That is the side farthest from
  the portal block that is not the depot spur's side, picked on its own fork. The other sides stay as v2.
- **Access road**: the side's avenue continues past the perimeter road as a real carriageway with verges to the base gate. It is a named
  street record, dressed (shoved convoy wrecks, barriers, a restricted-area sign) and never blocked for the truck. Truck access and the
  route back to the command tent are guaranteed.
- **The compound**: a fence line of about 200–230 m along the side by 140–160 m deep, with:
  - a vehicle gate with a guard booth and boom gate at the road's end, plus one or two on-foot fence breaches;
  - corner watchtowers and HESCO walling on the front;
  - the motor pool (a garage plus a hardstand of army-truck / utility-vehicle wrecks and a fuel point);
  - two barracks;
  - the command post (two storeys and a reachable roof);
  - the armory (a vault);
  - a parade ground with a flagpole, and a helipad (pad markings and a windsock).
- **Fog-pressure boundary**: the clear region is the union of the v2 `clear` rect, the road corridor and the compound plus a walking band
  (`SurfaceBoundary.lobes`). `fogPressureAt` takes the nearest clear rect, and both the hazard and the visible green fog read it (one
  source of truth). The walkable ground is the union of each clear rect grown by the v2 reach (`SurfaceBoundary.walk`). Cells outside it
  are the last-resort SOLID fill, hidden by the surroundings, never a drawn wall.
- The grid is padded on the base side only. Generation time and array-buffer sizes are reported (`SURFACE_GEN_STATS`) and checked, with no
  draw-range or graphics cut.

## The record — `SurfaceInfo.base` (gen/surface/surfaceTypes.ts `SurfaceBase`)

- Base buildings are ordinary `SurfaceBuilding`s of kind `'military'`. Their programmes are `base-gatehouse`, `base-motor-pool`,
  `base-barracks`, `base-command` and `base-armory`, with interiors from the rooms planner.
- Zones name the spaces. `finds` indexes the three weapon pickups and their special ammo. `armored` indexes the armored spawns. `crates`
  holds the ammo crates' poses and contents tables. `loading` is the truck's haul point.

### New prop kinds (lane KIT/LOOK defines; GEN plans them PENDING with these boxes until defined)

Boxes are w × d × h in metres, with the front at +Z:

| Kind | Box | Sight | What it is |
|---|---|---|---|
| `srHesco` | 2.1 × 1.05 × 1.4 | yes | A two-cell HESCO bastion section (wire-mesh / geotextile filled). |
| `srConcertina` | 3.0 × 0.9 × 0.9 | no | A concertina wire coil run. |
| `srWatchtower` | 3.2 × 3.2 × 8.0 | no | A steel-leg guard tower: platform, sandbagged rail, roof. Anchored. |
| `srBoomGate` | 0.6 × 0.6 × 1.25 | no | A barrier post and counterweight; the arm stands raised or broken (visual only). |
| `srGuardBooth` | 2.2 × 2.2 × 2.8 | yes | A sentry box at the gate. |
| `srFlagpole` | 0.5 × 0.5 × 10 | no | A flagpole with a tattered flag. |
| `srWindsock` | 0.5 × 0.5 × 6.0 | no | (optional) A helipad windsock mast. |
| `srWeaponRack` | 1.6 × 0.5 × 1.7 | no | An empty armory weapon rack. Guns lie on or against it as pickups, never baked in. |
| `srBunkBed` | 2.0 × 0.95 × 1.75 | no | A steel double bunk. |

The planned `srHeliWreck` and `srWreckHumvee` models were dropped: the hardstand and the helipad use the existing approved wreck kinds,
and the helipad is marked by its pad and the windsock.

### Asset route

New models were planned as Codex design images, then Meshy image-to-3D. In this task's launch the Meshy tools were refused by the
harness before any request left the worker, and Codex blocked the two long-gun designs at its output stage. So every runtime model here
is derived from **approved existing assets**: cut-downs, scaled and colour-graded variants and kitbashes of approved models. Simple
architecture is hand-built from existing approved texture sets. No paid generation was spent. Raw generation records stay private, in the
task folder.

## Armored zombies (lane ARMOR)

- They are a spawn flag (`ZombieSpawn.armored`), not a new family. The body is an ordinary zombie archetype with a helmet and a plate
  carrier, and is stronger.
- **The armor's effect is real and readable:**
  - While the plate stands, torso hits pass only `armorPen` of their damage. The rest is spent on the plate's hp. When the plate is spent
    it flies off, and torso hits are full again.
  - The helmet does the same for head hits.
  - Limbs are bare.
  - Fire and explosives ignore it.
  - A mitigated hit sparks and rings metal and skips the blood. A broken plate or helmet visibly leaves the body.
- `WeaponDef.armorPen` sets the through-fraction per weapon. Absent means the caliber default.
- Armored enemies are placed only inside the base and none outside it. They are permanent layout spawns, so kills are remembered and
  never refilled.
- The numbers, the feedback, the look and the saves are in `docs/enemy-spawns.md` "Armored soldier zombies".

## Base-only weapons (lane ARMS; ids in items/militaryBaseIds.ts)

| Weapon | Id | Ammo | Magazine | Feel |
|---|---|---|---|---|
| **Barrage** LMG | `barrage` | 5.56 | 100-round box | Heavy, sustained fire, long box reload. |
| **Breacher** sawed-off semi-auto combat shotgun | `breacher` | 12 gauge | 4 + 1 | Fast, wide and short-ranged. |
| **Magistrate** .50 hand cannon | `magistrate` | base-only `ammo_50ae` | 7 | Huge per-shot damage and kick. |

Each gun has:

- distinct handling;
- normal held and world models, derived from approved gun models and cooked normally (see Asset route);
- ammo, reload, a HUD icon, a tooltip and audio (existing approved gun voices, shared / processed);
- one of each per base, as layout pickups.

They are never in general loot, weapon-find pools, merchants or the dev drop.

## Wheeled ammo crates (lane CRATE)

- A new train-equipment `dolly` kind, `ammo-crate`, on the proven hand truck. Its slots take ammunition only.
- Its finite contents are rolled once from `AMMO_CRATE_TABLES` on the district's first build. They are never refilled.
- It is rolled, secured on the truck's bed points, taken off, and wheeled through the Subway cargo lift or the Office / Mall connector into
  the parked train. Uid, contents and pose are kept across the journey, saves, Continue, Retry and export / import, with no duplicate.

## Map (lane MAP)

The checkpoint's planning map and the truck's dash map show the base:

- the compound outline, the gate and the road;
- the named buildings and zones;
- its name.

The main district stays as readable as before.

How it is built (world/surface/map{Model,Draw,Labels}.ts; tests/surface-map-military-base.test.ts):

- **Outline and frame.** The sheet's outline is the city's extent plus GEN's clear lobes (`SurfaceBoundary.lobes`: the road corridor and
  the compound with its band). Its frame is the outline's bounding box plus 16 m behind the fence for the base's name.
  - The grid continues over the frame in equal squares near the city's pitch, lettered from the frame's corner.
  - The exploration record covers the frame. The fog is shaded on the outline only.
  - Beyond the outline the sheet is plain margin paper with a blue neat line ("District edge").
  - A live marker beyond the outline is pinned to its nearest edge "(in the fog)".
- **Base layer.** It draws:
  - the HESCO front (double line), the chain-link runs (ticked line) and the vehicle gate (posts and a dashed boom);
  - the on-foot breaches (blue chevrons, labelled "Breach"), the watchtowers and the helipad's H;
  - the open zones as dashed plots;
  - the legend rows for all of these.
- **Labels.** The city's labels are placed first, exactly as on the same sheet without its base, and kept to the city's extent. The
  base's labels follow, over the frame:
  - its name (red, district-level, behind the compound);
  - the access road ("<name> Road");
  - the buildings (armory first);
  - GEN's base notes (one block per place) and the reports;
  - the zone names (along rows across their own plot, else beside it);
  - the breaches.
- **Table and dash copy.** The small copy fits the whole frame. It names the base, its armory and its motor pool; the full sheet (E)
  names every base building.
- **Version 1 / 2 sheets** are byte-identical to before: the frame is the extent.

## Lane ownership

| Lane | Owns |
|---|---|
| GEN | `gen/surface/**`, `world/surface/fogPressure.ts` (the pure field), the version plumbing in `game.ts` (`sectionGenInputs` / `generateSection`), base programmes in `gen/surface/rooms/` |
| LOOK / KIT | `gen/surface/kinds.ts` (new kinds), `world/surface/{kit,kitMesh,arch*,look*}.ts`, the volumetric fog's multi-rect uniforms (`render/volumetric.ts`, `world/surface/fogAir.ts`) |
| ARMS | `weapons/**`, `items/**` gun / ammo defs, `ui/` icons, `audio/gunVoices.ts`, market / dev-drop exclusions, `tools/asset-pipeline/weapons/` |
| ARMOR | `ai/armoredZombie.ts`, `ai/zombieActor.ts` / `brain.ts` hooks, the bullet paths in `game.ts` / `world/sentryTurret.ts` |
| CRATE | `craft/equipment.ts` (`ammo-crate`), `world/trainEquipment*.ts`, `world/surface/cargo*.ts`, the crate tables in `items/lootTables.ts` |
| MAP | `world/surface/map*.ts`, `world/surface/truckDashMap.ts` |

The lead owns the generation ledger. All Codex images and Meshy jobs go through the lead.
