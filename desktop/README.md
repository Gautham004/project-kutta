# Desktop application

The desktop shell is not implemented. The planned application will package the shared frontend with pywebview and communicate with the local Python engine; calculations and storage will remain on the user's computer.

Future work must define a versioned, validated local interface, SQLite storage and migrations, asynchronous solver progress/cancellation, native import/export, and Windows packaging. No installer or solver is provided by this repository yet.
