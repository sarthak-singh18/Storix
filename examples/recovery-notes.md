# A little failure. A lot of resilience.

This is an example object for the Storix failure laboratory. Upload this file,
inspect its actual replica owners, stop one owner, and download the file again.

Next, choose a healthy owner and inject corruption. Run an integrity scrub.
The mismatch should appear in the event stream, followed by a repair event.
The downloaded bytes should still match this source file.

Finally, reconnect the stopped member. A background reconciliation pass delivers
pending hints and verifies all target owners before releasing fallback copies.

The dashboard does not simulate successful operations. Each result comes from
the Java control plane and independently running filesystem storage nodes.
