# Desktop application

The desktop shell is not implemented. The planned application will package the desktop UI with pywebview and communicate with the local Python engine. All engineering calculations, ranking, database operations, and simulations will run on the user's computer.

A prototype of the UI is in [`frontend/`](../frontend/README.md). It replays recorded engine output. The [Phase 8A document](../docs/PHASE_8A_DESKTOP_UI.md) proposes the local interface between the UI and the engine.

Future work must define a versioned, validated local interface, project storage and migrations, asynchronous solver progress/cancellation, and native import/export. Desktop packaging and Windows-specific testing are deferred until the project owner has access to their computer. No installer or solver is provided by this repository yet.
