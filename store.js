/* طبقة البيانات: Turso (SQLite) عبر HTTP. شغالة في المتصفح وفي Node للاختبارات. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CropStore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PUBLIC_COLS = "id,created_at,kind,farmer_name,phone,crop,quantity,unit,price,governorate,place,notes,status,sold_price,sold_at,reports";

  function decodeCell(cell) {
    if (!cell) return null;
    var t = cell.type;
    if (t === "null") return null;
    if (t === "integer") return parseInt(cell.value, 10);
    if (t === "float") return parseFloat(cell.value);
    if (t === "text") return cell.value;
    return cell.value;
  }

  function rowsToObjects(result) {
    if (!result || !result.cols) return [];
    var names = result.cols.map(function (c) { return c.name; });
    return (result.rows || []).map(function (row) {
      var o = {};
      for (var i = 0; i < names.length; i++) o[names[i]] = decodeCell(row[i]);
      return o;
    });
  }

  function argType(v) {
    if (v == null) return "null";
    if (typeof v === "number") return Number.isInteger(v) ? "integer" : "float";
    return "text";
  }

  function makeStore(url, token, fetchImpl) {
    var doFetch = fetchImpl || (typeof fetch !== "undefined" ? fetch : null);
    if (!doFetch) throw new Error("no-fetch");
    var base = String(url).replace(/\/+$/, "");

    function run(stmts) {
      var body = {
        requests: stmts.map(function (s) {
          return {
            type: "execute",
            stmt: {
              sql: s.sql,
              args: (s.args || []).map(function (a) { return { type: argType(a), value: a == null ? null : String(a) }; })
            }
          };
        }).concat([{ type: "close" }])
      };
      return doFetch(base + "/v2/pipeline", {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error("db-" + r.status + " " + t.slice(0, 200)); });
        return r.json();
      }).then(function (j) {
        if (j.error) throw new Error(j.error);
        return (j.results || []).map(function (x) {
          return x.type === "ok" ? x.response.result : { error: x };
        });
      });
    }

    function listPosts(days, limit) {
      var since = new Date(Date.now() - (days || 90) * 86400000).toISOString();
      return run([{
        sql: "SELECT " + PUBLIC_COLS + " FROM posts WHERE created_at >= ? AND status <> 'hidden' ORDER BY created_at DESC LIMIT ?",
        args: [since, limit || 500]
      }]).then(function (res) { return rowsToObjects(res[0]); });
    }

    function create(row) {
      return run([{
        sql: "INSERT INTO posts (id,created_at,kind,farmer_name,phone,crop,quantity,unit,price,governorate,place,notes,status,reports,manage_key) " +
             "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'open',0,?)",
        args: [row.id, row.created_at, row.kind, row.farmer_name, row.phone, row.crop, row.quantity,
               row.unit, row.price, row.governorate, row.place, row.notes, row.manage_key]
      }]).then(function (res) {
        if (res[0] && res[0].error) throw new Error("insert-failed");
        return row.id;
      });
    }

    function markSold(id, key, soldPrice) {
      return run([{
        sql: "UPDATE posts SET status='sold', sold_price=?, sold_at=? WHERE id=? AND manage_key=?",
        args: [soldPrice, new Date().toISOString(), id, key]
      }]).then(function (res) {
        var n = (res[0] && res[0].affected_row_count) || 0;
        if (!n) throw new Error("not-yours");
        return n;
      });
    }

    function reopen(id, key) {
      return run([{
        sql: "UPDATE posts SET status='open', sold_price=NULL, sold_at=NULL WHERE id=? AND manage_key=?",
        args: [id, key]
      }]).then(function (res) {
        var n = (res[0] && res[0].affected_row_count) || 0;
        if (!n) throw new Error("not-yours");
        return n;
      });
    }

    function remove(id, key) {
      return run([{ sql: "DELETE FROM posts WHERE id=? AND manage_key=?", args: [id, key] }])
        .then(function (res) {
          var n = (res[0] && res[0].affected_row_count) || 0;
          if (!n) throw new Error("not-yours");
          return n;
        });
    }

    function report(id, deviceId) {
      return run([{
        sql: "INSERT OR IGNORE INTO reports (post_id, device_id, created_at) VALUES (?,?,?)",
        args: [id, deviceId, new Date().toISOString()]
      }]).then(function (res) {
        var added = (res[0] && res[0].affected_row_count) || 0;
        if (!added) return 0;
        return run([{
          sql: "UPDATE posts SET reports = reports + 1, status = CASE WHEN reports + 1 >= 3 THEN 'hidden' ELSE status END WHERE id = ?",
          args: [id]
        }]).then(function () { return 1; });
      });
    }

    return {
      run: run,
      listPosts: listPosts,
      create: create,
      markSold: markSold,
      reopen: reopen,
      remove: remove,
      report: report
    };
  }

  return { makeStore: makeStore, rowsToObjects: rowsToObjects, PUBLIC_COLS: PUBLIC_COLS };
});
