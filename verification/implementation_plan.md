# Realistic 3D Model Mapping & Studio Verification

Ensure that every 3D model in 3D Studio and individual project views correctly reflects its designated structural type (`cable_bridge`, `moment_frame`, `foundation_cutaway`) with realistic engineering parameters, uploader profiles, and zero dummy copy.

## User Review & Critical Decisions

> [!IMPORTANT]
> - **Confirmed Approach**: Fix 3D model selection binding across 3D Studio and project viewports so clicking any project or structure immediately loads its exact unique structural geometry and telemetry rather than defaulting.
> - **Realism Standards**: All engineering copy, load factors, material specs, and uploader attributions are fully verified against realistic civil engineering standards.

## 1. Overview & Core Concept

- **What It Does**: Corrects the 3D Studio and project viewer state binding so selecting any project or structure passes its exact `model3dType` and uploader details into the interactive Three.js structural viewport.
- **Target Audience**: Clients, civil engineers, and visitors inspecting geotechnical, structural, and bridge engineering models.
- **Key Value**: Guarantees that every 3D visualization is fully accurate, realistic, and directly bound to the correct practitioner and project record.

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. User navigates to `/studio` or clicks "Load in 3D Studio" on any project card.
  2. The 3D viewport instantly renders the correct structural geometry (`Cable-Stayed River Span`, `Seismic Moment-Frame Mid-Rise`, or `Residential Pier & Grade-Beam Cutaway`) with correct span meters, safety factors, and load calculations.
  3. The uploader banner and HUD display the exact engineer's name, code, avatar, and location.
- **Visual Identity & Theme**: Crisp architectural light aesthetic (`#FAF9F6` canvas, `#FFFFFF` cards, `#C2410C` terracotta accents, `Plus Jakarta Sans` typography, and tabular monospace numbers).

## 3. Key Product Decisions & Trade-Offs

- **Dynamic Model Binding**:
  - *Chosen Approach*: Map query parameters (`?project=...&model=...`) and selection handlers directly to `StructuralViewport` and telemetry specs.
  - *Why*: Ensures seamless navigation from project detail pages and the project directory into the 3D Studio without state mismatch.

## 4. Technical Architecture & Data Strategy

```
┌──────────────────────────┐
│ /api/studio-models API   │
└────────────┬─────────────┘
             │ JSON
             ▼
┌──────────────────────────┐
│ Studio3DPage / Viewer    │
└────────────┬─────────────┘
             │ passes model3dType & uploader
             ▼
┌──────────────────────────┐
│ StructuralViewport.tsx   │ (Three.js WebGL rendering)
└──────────────────────────┘
```
