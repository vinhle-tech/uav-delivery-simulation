"use strict";

const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const { connectHardware } = require("../src/simulation/hardware-mqtt");

test("MQTT bridge waits for both subscriptions on every connection", (t) => {
  const filename = path.resolve(__dirname, "../../../experiments/mqtt-spike/.env");
  const read = fs.readFileSync;
  t.mock.method(fs, "readFileSync", (file, ...args) => file === filename
    ? Buffer.from("MQTT_HOST=broker.example.invalid\nMQTT_USERNAME=fixture\nMQTT_PASSWORD=fixture")
    : read(file, ...args));
  const previousNamespace = process.env.MISSION_MQTT_NAMESPACE;
  process.env.MISSION_MQTT_NAMESPACE = "bridge-test";
  t.after(() => {
    if (previousNamespace === undefined) delete process.env.MISSION_MQTT_NAMESPACE;
    else process.env.MISSION_MQTT_NAMESPACE = previousNamespace;
  });

  const client = new EventEmitter();
  const callbacks = [];
  const subscriptions = [];
  client.subscribe = (topics, options, callback) => {
    subscriptions.push({ topics, qos: options.qos });
    callbacks.push(callback);
  };
  client.publish = () => assert.fail("This test must not publish");
  client.end = t.mock.fn();
  const load = Module._load;
  t.mock.method(Module, "_load", function (request, ...args) {
    if (request !== "mqtt") return load.call(this, request, ...args);
    return {
      connect(url, options) {
        assert.equal(url, "mqtts://broker.example.invalid:8883");
        assert.equal(options.clean, true);
        assert.equal(options.resubscribe, false);
        return client;
      },
    };
  });

  const bridge = connectHardware({ emit() {} });
  t.after(() => bridge.close());
  const ready = () => bridge.hardware.status().brokerReady;
  const granted = [{ qos: 0 }, { qos: 0 }];
  const prefix = "uav-delivery/bridge-test/dev/uav-01";

  client.emit("connect");
  assert.equal(ready(), false);
  callbacks.shift()(null, granted);
  assert.equal(ready(), true);

  client.emit("close");
  client.emit("reconnect");
  assert.equal(ready(), false);
  client.emit("connect");
  callbacks.shift()(null, [{ qos: 0 }, { qos: 128 }]);
  assert.equal(ready(), false);

  client.emit("close");
  client.emit("reconnect");
  client.emit("connect");
  assert.equal(ready(), false);
  callbacks.shift()(null, granted);
  assert.equal(ready(), true);
  assert.notEqual(bridge.hardware.status().status, "ONLINE");
  assert.deepEqual(subscriptions, Array.from({ length: 3 }, () => ({
    topics: [prefix + "/telemetry", prefix + "/ack"], qos: 0,
  })));
});

test("production bridge requires ownership, uses a stable MQTT ID and fences publication after loss", async t => {
  const env = { NODE_ENV:"production", MQTT_HOST:"broker.example.invalid", MQTT_USERNAME:"fixture",
    MQTT_PASSWORD:"fixture", MISSION_MQTT_NAMESPACE:"cloud-fixture" };
  assert.throws(() => connectHardware({emit(){}}, {env}), /ownership/);
  let active = true;
  const owner = { active:()=>active, verify:async()=>active };
  const clients = [];
  const optionsSeen = [];
  const load = Module._load;
  t.mock.method(Module, "_load", function (request, ...args) {
    if (request !== "mqtt") return load.call(this, request, ...args);
    return {connect(_url,options) {
      optionsSeen.push(options);
      const client = new EventEmitter();
      client.connected=true;
      client.subscribe=(_topics,_options,cb)=>cb(null,[{qos:0},{qos:0}]);
      client.publish=t.mock.fn();
      client.end=(_force,_options,cb)=>cb();
      clients.push(client);
      return client;
    }};
  });
  const realtime={emit(){}};
  const first=connectHardware(realtime,{owner,env});
  t.after(()=>first.close());
  clients[0].emit("connect");
  assert.equal(first.hardware.status().brokerReady,true);
  await first.close();
  const second=connectHardware(realtime,{owner,env});
  t.after(()=>second.close());
  assert.equal(optionsSeen[0].clientId,optionsSeen[1].clientId);
  assert.equal(optionsSeen[1].reconnectPeriod,0);
  assert.equal(optionsSeen[1].rejectUnauthorized,true);
  active=false;
  clients[1].emit("connect");
  assert.equal(second.hardware.status().brokerReady,false);
  assert.equal(clients[1].publish.mock.callCount(),0);
});
