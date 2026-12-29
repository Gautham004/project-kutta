# Desktop application

The desktop shell is not implemented. The planned application will package the desktop UI with pywebview and communicate with the local Python engine. All engineering calculations, ranking, database operations, and simulations will run on the user's computer.

Future work must define a versioned, validated local interface, SQLite storage and migrations, asynchronous solver progress/cancellation, and native import/export. Desktop packaging and Windows-specific testing are deferred until the project owner has access to their computer. No installer or solver is provided by this repository yet.
