import express from "express";
import { getFirestore } from "firebase-admin/firestore";

const router = express.Router();

router.use((req, res, next) => {
    console.log(`[Router Request]: ${req.method} ${req.path}`);
    next();
});

router.get("/", async (req, res, next) => {
    try {
        res.set(
            "Cache-Control",
            "public, max-age=0, s-maxage=86400, stale-while-revalidate=600",
        ); // updates daily

        res.render("home", {
            featuredItems: [],
        });
    } catch (error) {
        next(error);
    }
});

router.get("/catalog/item/:itemId", async (req, res, next) => {
    try {
        // get item
        const docSnapshot = await getFirestore()
            .collection("items")
            .doc(req.params.itemId)
            .get();

        if (!docSnapshot.exists) {
            return res.status(404).send("Item not found.");
        }

        const item = {
            id: docSnapshot.id,
            ...(docSnapshot.data() || {}),
        };

        const variationIds = (item.variations || []).map((v) => v.id);

        if (variationIds.length > 0) {
            const inventoryRefs = variationIds.map((id) =>
                getFirestore().collection("inventory").doc(id),
            );

            const inventoryDocs = await getFirestore().getAll(...inventoryRefs);

            inventoryDocs.forEach((snap) => {
                if (snap.exists) {
                    const targetVariation = item.variations.find(
                        (v) => v.id === snap.id,
                    );
                    if (targetVariation) {
                        targetVariation.quantity = snap.data().quantity;
                    }
                }
            });
        }

        // get related up to 10 related items
        const relatedItemsSnapshot = await getFirestore()
            .collection("items")
            .where("categories", "array-contains-any", item.categories)
            .limit(10)
            .get();

        const relatedItems = relatedItemsSnapshot.docs.map((doc) => ({
            id: doc.id,
            ...(doc.data() || {}),
        }));

        res.set(
            "Cache-Control",
            "public, max-age=300, s-maxage=600, stale-while-revalidate=3600",
        ); // updates every 10 minutes
        res.render("catalog-item", {
            item: item,
            relatedItems: relatedItems,
        });
    } catch (error) {
        next(error);
    }
});

router.get("/catalog{/:categoryName}", async (req, res, next) => {
    try {
        let query = getFirestore().collection("items");

        const categoryName = req.params?.categoryName
            ? decodeURIComponent(req.params.categoryName)
            : undefined;

        if (categoryName) {
            query = query.where(
                "categories",
                "array-contains",
                decodeURIComponent(req.params.categoryName),
            );
        }

        const itemsSnapshot = await query.get();

        const items = itemsSnapshot.docs.map((doc) => ({
            id: doc.id,
            ...(doc.data() || {}),
        }));

        res.set(
            "Cache-Control",
            "public, max-age=300, s-maxage=600, stale-while-revalidate=3600",
        ); // updates every 10 minutes
        res.render("catalog", {
            categoryName: categoryName,
            items: items,
        });
    } catch (error) {
        next(error);
    }
});

router.get("/checkout", async (req, res) => {
    res.render("checkout");
});

router.get("/confirmation/:orderId", async (req, res) => {
    const orderSnapshot = await getFirestore()
        .collection("events")
        .doc(req.params.orderId)
        .get();
    const order = {
        id: orderSnapshot.id,
        ...(orderSnapshot.data() || {}),
    };
    res.set(
        "Cache-Control",
        "public, max-age=0, s-maxage=86400, stale-while-revalidate=600",
    ); // updates daily
    res.render("confirmation", {
        order: order,
    });
});

router.get("/events", async (req, res, next) => {
    try {
        const eventsSnapshot = await getFirestore()
            .collection("events")
            .orderBy("start", "asc")
            .get();
        const events = eventsSnapshot.docs.map((doc) => ({
            id: doc.id,
            ...(doc.data() || {}),
        }));
        events.map((event) => {
            event.schema = JSON.stringify({
                "@context": "https://schema.org",
                "@type": "Event",
                name: event.name || event.title,
                startDate: event.start,
                endDate: event.end,
                eventAttendanceMode:
                    event.attendanceMode || "https://schema.org",
                eventStatus: "https://schema.org",
                location: {
                    "@type": "Place",
                    name: event.location,
                    address: {
                        "@type": "PostalAddress",
                        streetAddress: event.street,
                        addressLocality: event.city,
                        addressRegion: event.state,
                        postalCode: event.zip,
                        addressCountry: event.country || "US",
                    },
                },
                description: event.description,
                organizer: {
                    "@type": "Organization",
                    name: event.organizer,
                    url: event.website,
                },
                attendee: {
                    "@type": "Organization",
                    name: "The Fang Farm",
                    url: "thefangfam.com",
                },
            });
        });
        res.set(
            "Cache-Control",
            "public, max-age=0, s-maxage=86400, stale-while-revalidate=600",
        ); // updates daily
        res.render("events", {
            events: events,
        });
    } catch (error) {
        next(error);
    }
});

router.get("/events/:eventId", async (req, res, next) => {
    try {
        const eventSnapshot = await getFirestore()
            .collection("events")
            .doc(req.params.eventId)
            .get();

        if (!eventSnapshot.exists) {
            return res.status(404).render("404");
        }

        const event = {
            id: eventSnapshot.id,
            ...(eventSnapshot.data() || {}),
        };

        // update daily
        res.set(
            "Cache-Control",
            "public, max-age=0, s-maxage=86400, stale-while-revalidate=600",
        );

        res.render("event", {
            event: event,
        });
    } catch (error) {
        next(error);
    }
});

router.get("/bioactive", async (req, res, next) => {
    res.render("bioactive");
});

router.get("/care-guides{/:template}{/:identifier}", async (req, res, next) => {
    try {
        const template = req.params?.template
            ? decodeURIComponent(req.params.template)
            : undefined;
        const identifier = req.params?.identifier
            ? decodeURIComponent(req.params.identifier)
            : undefined;

        // update daily
        res.set(
            "Cache-Control",
            "public, max-age=0, s-maxage=86400, stale-while-revalidate=600",
        );

        if (!template) {
            res.render("care-guides", {
                template: res.locals.isFangFarm ? "inverts" : "plants",
            });
        } else if (!identifier) {
            res.render("care-guides", {
                template: template,
            });
        } else {
            switch (template) {
                case "plants":
                    const commonNameLookup = {
                        pinguicula: "Butterworts",
                        drosera: "Sundews",
                        sarracenia: "North American Pitcher Plants",
                        dionaea: "Venus Flytrap",
                        nepenthes: "Tropical Pitcher Plants",
                    };

                    const plantName =
                        commonNameLookup[identifier.toLowerCase()];

                    if (!plantName) res.status(404).render("404");
                    else
                        res.render("plant-care-guide", {
                            plantGenus: identifier,
                            plantName: plantName,
                        });

                    break;
                case "inverts":
                    const validInverts = ["millipedes"];
                    console.log(validInverts[0], identifier.toLowerCase());
                    if (!validInverts.includes(identifier.toLowerCase()))
                        res.status(404).render("404");
                    else
                        res.render("invert-care-guide", {
                            invert: identifier,
                        });
                    break;
                default:
                    res.redirect("/care-guides");
                    break;
            }
        }
    } catch (error) {
        next(error);
    }
});

export default router;
