"use strict";
// Single process, one engine per persisted execution. No automatic replay after restart.
class EngineRegistry {
  constructor() {
    this.entries = new Map();
  }
  get(id) {
    return this.entries.get(id);
  }
  set(id, engine, execution) {
    this.entries.set(id, {
      engine,
      revision: execution.revision,
      simTimeSec: execution.snapshot.simTimeSec,
    });
  }
  delete(id) {
    this.entries.delete(id);
  }
}
module.exports = { EngineRegistry };
